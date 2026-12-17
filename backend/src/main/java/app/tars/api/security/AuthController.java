package app.tars.api.security;

import app.tars.api.security.AuthDtos.AuthResponse;
import app.tars.api.security.AuthDtos.LoginRequest;
import app.tars.api.security.AuthDtos.RegisterRequest;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseCookie;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/auth")
public class AuthController {
    private static final String COOKIE = "tars_refresh";
    private final AuthService auth;
    private final boolean production;
    private final long refreshDays;

    public AuthController(AuthService auth, @Value("${spring.profiles.active:}") String profile,
                          @Value("${tars.security.jwt.refresh-token-days}") long refreshDays) {
        this.auth = auth; this.production = profile.contains("prod"); this.refreshDays = refreshDays;
    }

    @PostMapping("/register")
    public AuthResponse register(@Valid @RequestBody RegisterRequest request, HttpServletResponse response) {
        return writeSession(auth.register(request), response);
    }

    @PostMapping("/login")
    public AuthResponse login(@Valid @RequestBody LoginRequest request, HttpServletResponse response) {
        return writeSession(auth.login(request), response);
    }

    @PostMapping("/refresh")
    public AuthResponse refresh(HttpServletRequest request, HttpServletResponse response) {
        return writeSession(auth.refresh(readCookie(request)), response);
    }

    @PostMapping("/logout")
    public void logout(HttpServletRequest request, HttpServletResponse response) {
        auth.logout(readCookie(request));
        response.addHeader(HttpHeaders.SET_COOKIE, cookie("", 0).toString());
    }

    private AuthResponse writeSession(AuthService.IssuedSession issued, HttpServletResponse response) {
        response.addHeader(HttpHeaders.SET_COOKIE, cookie(issued.refreshToken(), refreshDays * 24 * 60 * 60).toString());
        return issued.response();
    }

    private ResponseCookie cookie(String value, long maxAge) {
        return ResponseCookie.from(COOKIE, value).httpOnly(true).secure(production).sameSite(production ? "None" : "Lax")
                .path("/api/auth").maxAge(maxAge).build();
    }

    private static String readCookie(HttpServletRequest request) {
        if (request.getCookies() == null) return null;
        for (var cookie : request.getCookies()) if (COOKIE.equals(cookie.getName())) return cookie.getValue();
        return null;
    }
}
