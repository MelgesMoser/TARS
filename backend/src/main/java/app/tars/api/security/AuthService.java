package app.tars.api.security;

import app.tars.api.security.AuthDtos.AuthResponse;
import app.tars.api.security.AuthDtos.LoginRequest;
import app.tars.api.security.AuthDtos.RegisterRequest;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.JwtClaimsSet;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.JwtEncoderParameters;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;

@Service
public class AuthService {
    private final UserRepository users;
    private final RefreshTokenRepository refreshTokens;
    private final PasswordEncoder passwords;
    private final JwtEncoder jwtEncoder;
    private final long accessMinutes;
    private final long refreshDays;
    private final SecureRandom random = new SecureRandom();

    public AuthService(UserRepository users, RefreshTokenRepository refreshTokens, PasswordEncoder passwords,
                      JwtEncoder jwtEncoder, @Value("${tars.security.jwt.access-token-minutes}") long accessMinutes,
                      @Value("${tars.security.jwt.refresh-token-days}") long refreshDays) {
        this.users = users; this.refreshTokens = refreshTokens; this.passwords = passwords;
        this.jwtEncoder = jwtEncoder; this.accessMinutes = accessMinutes; this.refreshDays = refreshDays;
    }

    @Transactional
    public IssuedSession register(RegisterRequest request) {
        String email = normalizeEmail(request.email());
        if (users.existsByEmail(email)) throw new ResponseStatusException(HttpStatus.CONFLICT, "Este e-mail já está cadastrado.");
        UserEntity user = users.save(new UserEntity(email, passwords.encode(request.password()), request.displayName()));
        return issue(user);
    }

    @Transactional
    public IssuedSession login(LoginRequest request) {
        UserEntity user = users.findByEmail(normalizeEmail(request.email())).orElseThrow(() -> new BadCredentialsException("E-mail ou senha inválidos."));
        if (!passwords.matches(request.password(), user.getPasswordHash())) throw new BadCredentialsException("E-mail ou senha inválidos.");
        return issue(user);
    }

    @Transactional
    public IssuedSession refresh(String rawToken) {
        if (rawToken == null || rawToken.isBlank()) throw new BadCredentialsException("Sessão expirada. Entre novamente.");
        RefreshTokenEntity token = refreshTokens.findByTokenHash(hash(rawToken)).orElseThrow(() -> new BadCredentialsException("Sessão expirada. Entre novamente."));
        if (token.getRevokedAt() != null || token.getExpiresAt().isBefore(Instant.now())) throw new BadCredentialsException("Sessão expirada. Entre novamente.");
        token.revoke();
        return issue(token.getUser());
    }

    @Transactional
    public void logout(String rawToken) {
        if (rawToken == null || rawToken.isBlank()) return;
        refreshTokens.findByTokenHash(hash(rawToken)).ifPresent(RefreshTokenEntity::revoke);
    }

    private IssuedSession issue(UserEntity user) {
        Instant now = Instant.now();
        Instant expiry = now.plus(Duration.ofMinutes(accessMinutes));
        JwtClaimsSet claims = JwtClaimsSet.builder().issuer("tars-api").issuedAt(now).expiresAt(expiry)
                .subject(user.getId().toString()).claim("email", user.getEmail()).claim("name", user.getDisplayName()).build();
        String access = jwtEncoder.encode(JwtEncoderParameters.from(
                org.springframework.security.oauth2.jwt.JwsHeader.with(MacAlgorithm.HS256).build(), claims)).getTokenValue();
        byte[] bytes = new byte[48]; random.nextBytes(bytes);
        String refresh = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
        refreshTokens.save(new RefreshTokenEntity(user, hash(refresh), now.plus(Duration.ofDays(refreshDays))));
        return new IssuedSession(new AuthResponse(access, "Bearer", Duration.between(now, expiry).toSeconds(), UserResponse.from(user)), refresh);
    }

    private static String normalizeEmail(String email) { return email.trim().toLowerCase(); }

    private static String hash(String token) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(token.getBytes(StandardCharsets.UTF_8));
            return java.util.HexFormat.of().formatHex(digest);
        } catch (Exception e) { throw new IllegalStateException("SHA-256 unavailable", e); }
    }

    public record IssuedSession(AuthResponse response, String refreshToken) { }
}
