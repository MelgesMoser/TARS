package app.tars.api.notes;

import app.tars.api.security.UserEntity;
import app.tars.api.security.UserRepository;
import app.tars.api.university.DisciplineEntity;
import app.tars.api.university.DisciplineRepository;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.JsonNode;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/notes")
public class NoteController {
    private final NoteRepository notes;
    private final UserRepository users;
    private final DisciplineRepository disciplines;

    public NoteController(NoteRepository notes, UserRepository users, DisciplineRepository disciplines) {
        this.notes = notes; this.users = users; this.disciplines = disciplines;
    }

    @GetMapping
    @Transactional(readOnly = true)
    public List<NoteResponse> list(@org.springframework.security.core.annotation.AuthenticationPrincipal Jwt jwt,
                                   @RequestParam(required = false) UUID disciplineId,
                                   @RequestParam(defaultValue = "false") boolean archived,
                                   @RequestParam(required = false) String search) {
        UUID userId = userId(jwt);
        List<NoteEntity> rows = disciplineId == null ? notes.findAllByUser_IdAndArchivedOrderByPinnedDescUpdatedAtDesc(userId, archived)
                : notes.findAllByUser_IdAndDiscipline_IdAndArchivedOrderByPinnedDescUpdatedAtDesc(userId, disciplineId, archived);
        String term = search == null ? "" : search.trim().toLowerCase();
        return rows.stream().filter(row -> term.isEmpty() || row.getTitle().toLowerCase().contains(term)
                        || row.getContentJson().toLowerCase().contains(term) || (row.getTags() != null && row.getTags().toLowerCase().contains(term)))
                .map(NoteResponse::from).toList();
    }

    @PostMapping
    @Transactional
    @ResponseStatus(HttpStatus.CREATED)
    public NoteResponse create(@org.springframework.security.core.annotation.AuthenticationPrincipal Jwt jwt,
                               @Valid @RequestBody NoteRequest request) {
        UUID userId = userId(jwt);
        DisciplineEntity discipline = findDiscipline(request.disciplineId(), userId);
        validateContent(request.content());
        NoteEntity note = notes.save(new NoteEntity(findUser(userId), discipline, request.title(), request.content().toString(), normalizeTags(request.tags())));
        return NoteResponse.from(note);
    }

    @PutMapping("/{id}")
    @Transactional
    public NoteResponse update(@org.springframework.security.core.annotation.AuthenticationPrincipal Jwt jwt, @PathVariable UUID id,
                               @Valid @RequestBody NoteRequest request) {
        UUID userId = userId(jwt);
        NoteEntity note = findNote(id, userId);
        if (request.version() == null || request.version() != note.getVersion()) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Esta anotação foi alterada em outra sessão. Atualize para preservar as duas versões.");
        }
        validateContent(request.content());
        note.update(findDiscipline(request.disciplineId(), userId), request.title(), request.content().toString(), normalizeTags(request.tags()));
        notes.flush();
        return NoteResponse.from(note);
    }

    @PatchMapping("/{id}/pin")
    @Transactional
    public NoteResponse pin(@org.springframework.security.core.annotation.AuthenticationPrincipal Jwt jwt, @PathVariable UUID id,
                            @RequestParam boolean value) {
        NoteEntity note = findNote(id, userId(jwt)); note.setPinned(value); notes.flush(); return NoteResponse.from(note);
    }

    @PatchMapping("/{id}/archive")
    @Transactional
    public NoteResponse archive(@org.springframework.security.core.annotation.AuthenticationPrincipal Jwt jwt, @PathVariable UUID id,
                                @RequestParam boolean value) {
        NoteEntity note = findNote(id, userId(jwt)); note.setArchived(value); notes.flush(); return NoteResponse.from(note);
    }

    @PostMapping("/{id}/duplicate")
    @Transactional
    @ResponseStatus(HttpStatus.CREATED)
    public NoteResponse duplicate(@org.springframework.security.core.annotation.AuthenticationPrincipal Jwt jwt, @PathVariable UUID id) {
        UUID userId = userId(jwt);
        NoteEntity source = findNote(id, userId);
        DisciplineEntity discipline = findDiscipline(source.getDisciplineId(), userId);
        return NoteResponse.from(notes.save(new NoteEntity(findUser(userId), discipline, source.getTitle() + " (cópia)", source.getContentJson(), source.getTags())));
    }

    private static UUID userId(Jwt jwt) { return UUID.fromString(jwt.getSubject()); }
    private static void validateContent(JsonNode content) {
        if (content == null || !content.isObject() || !"doc".equals(content.path("type").asText())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "O conteúdo precisa ser um documento válido do editor.");
        }
        if (content.toString().length() > 500_000) throw new ResponseStatusException(HttpStatus.PAYLOAD_TOO_LARGE, "A anotação excede o tamanho permitido.");
    }
    private UserEntity findUser(UUID id) { return users.findById(id).orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Conta não encontrada.")); }
    private NoteEntity findNote(UUID id, UUID userId) { return notes.findByIdAndUser_Id(id, userId).orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Anotação não encontrada.")); }
    private DisciplineEntity findDiscipline(UUID id, UUID userId) {
        return id == null ? null : disciplines.findByIdAndUser_Id(id, userId).orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Disciplina não encontrada."));
    }
    private static String normalizeTags(List<String> tags) {
        if (tags == null || tags.isEmpty()) return null;
        return tags.stream().filter(tag -> tag != null && !tag.isBlank()).map(String::trim).distinct().limit(30)
                .map(tag -> tag.substring(0, Math.min(tag.length(), 50))).reduce((a, b) -> a + "\n" + b).orElse(null);
    }

    public record NoteRequest(@NotBlank @Size(max = 200) String title,
                              @jakarta.validation.constraints.NotNull JsonNode content,
                              UUID disciplineId,
                              @Size(max = 30) List<@Size(max = 50) String> tags,
                              Long version) { }
    public record NoteResponse(UUID id, String title, JsonNode content, UUID disciplineId, List<String> tags,
                               boolean pinned, boolean archived, long version, Instant createdAt, Instant updatedAt) {
        static NoteResponse from(NoteEntity note) {
            List<String> tags = note.getTags() == null || note.getTags().isBlank() ? List.of() : note.getTags().lines().toList();
            JsonNode content = new tools.jackson.databind.ObjectMapper().readTree(note.getContentJson());
            return new NoteResponse(note.getId(), note.getTitle(), content, note.getDisciplineId(), tags,
                    note.isPinned(), note.isArchived(), note.getVersion(), note.getCreatedAt(), note.getUpdatedAt());
        }
    }
}
