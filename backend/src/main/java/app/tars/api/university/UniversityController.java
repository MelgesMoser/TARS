package app.tars.api.university;

import app.tars.api.security.UserEntity;
import app.tars.api.security.UserRepository;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import org.springframework.http.HttpStatus;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/university")
public class UniversityController {
    private final UserRepository users;
    private final SemesterRepository semesters;
    private final DisciplineRepository disciplines;

    public UniversityController(UserRepository users, SemesterRepository semesters, DisciplineRepository disciplines) {
        this.users = users; this.semesters = semesters; this.disciplines = disciplines;
    }

    @GetMapping("/semesters")
    @Transactional(readOnly = true)
    public List<SemesterResponse> listSemesters(@org.springframework.security.core.annotation.AuthenticationPrincipal Jwt jwt) {
        return semesters.findAllByUser_IdOrderByStartsOnDesc(userId(jwt)).stream().map(SemesterResponse::from).toList();
    }

    @PostMapping("/semesters")
    @Transactional
    @ResponseStatus(HttpStatus.CREATED)
    public SemesterResponse createSemester(@org.springframework.security.core.annotation.AuthenticationPrincipal Jwt jwt,
                                           @Valid @RequestBody SemesterRequest request) {
        validateDates(request.startsOn(), request.endsOn());
        return SemesterResponse.from(semesters.save(new SemesterEntity(findUser(userId(jwt)), request.name(), request.startsOn(), request.endsOn())));
    }

    @PutMapping("/semesters/{id}")
    @Transactional
    public SemesterResponse updateSemester(@org.springframework.security.core.annotation.AuthenticationPrincipal Jwt jwt,
                                           @PathVariable UUID id, @Valid @RequestBody SemesterRequest request) {
        validateDates(request.startsOn(), request.endsOn());
        SemesterEntity semester = findSemester(id, userId(jwt));
        semester.update(request.name(), request.startsOn(), request.endsOn());
        return SemesterResponse.from(semester);
    }

    @PatchMapping("/semesters/{id}/archive")
    @Transactional
    public SemesterResponse archiveSemester(@org.springframework.security.core.annotation.AuthenticationPrincipal Jwt jwt, @PathVariable UUID id) {
        SemesterEntity semester = findSemester(id, userId(jwt)); semester.archive(); return SemesterResponse.from(semester);
    }

    @PatchMapping("/semesters/{id}/restore")
    @Transactional
    public SemesterResponse restoreSemester(@org.springframework.security.core.annotation.AuthenticationPrincipal Jwt jwt, @PathVariable UUID id) {
        SemesterEntity semester = findSemester(id, userId(jwt)); semester.restore(); return SemesterResponse.from(semester);
    }

    @GetMapping("/disciplines")
    @Transactional(readOnly = true)
    public List<DisciplineResponse> listDisciplines(@org.springframework.security.core.annotation.AuthenticationPrincipal Jwt jwt,
                                                     @RequestParam(required = false) UUID semesterId,
                                                     @RequestParam(defaultValue = "false") boolean includeArchived,
                                                     @RequestParam(required = false) String search) {
        UUID userId = userId(jwt);
        List<DisciplineEntity> rows = semesterId == null ? disciplines.findAllByUser_IdOrderByNameAsc(userId)
                : disciplines.findAllByUser_IdAndSemester_IdOrderByNameAsc(userId, semesterId);
        String term = search == null ? "" : search.trim().toLowerCase();
        return rows.stream().filter(row -> includeArchived || !row.isArchived())
                .filter(row -> term.isEmpty() || row.getName().toLowerCase().contains(term)
                        || (row.getProfessor() != null && row.getProfessor().toLowerCase().contains(term)))
                .map(DisciplineResponse::from).toList();
    }

    @PostMapping("/disciplines")
    @Transactional
    @ResponseStatus(HttpStatus.CREATED)
    public DisciplineResponse createDiscipline(@org.springframework.security.core.annotation.AuthenticationPrincipal Jwt jwt,
                                                @Valid @RequestBody DisciplineRequest request) {
        UUID userId = userId(jwt);
        SemesterEntity semester = findSemester(request.semesterId(), userId);
        if ("ARCHIVED".equals(semester.getStatus())) throw new ResponseStatusException(HttpStatus.CONFLICT, "Restaure o semestre antes de adicionar disciplinas.");
        DisciplineEntity row = new DisciplineEntity(findUser(userId), semester, request.name(), request.professor(), request.workloadHours(),
                request.color(), request.location(), request.description(), request.objectives());
        return DisciplineResponse.from(disciplines.save(row));
    }

    @PutMapping("/disciplines/{id}")
    @Transactional
    public DisciplineResponse updateDiscipline(@org.springframework.security.core.annotation.AuthenticationPrincipal Jwt jwt,
                                                @PathVariable UUID id, @Valid @RequestBody DisciplineRequest request) {
        UUID userId = userId(jwt);
        DisciplineEntity row = findDiscipline(id, userId);
        SemesterEntity semester = findSemester(request.semesterId(), userId);
        if ("ARCHIVED".equals(semester.getStatus())) throw new ResponseStatusException(HttpStatus.CONFLICT, "Restaure o semestre antes de mover disciplinas para ele.");
        row.update(request.name(), request.professor(), request.workloadHours(), request.color(), request.location(), request.description(), request.objectives());
        row.moveTo(semester);
        return DisciplineResponse.from(row);
    }

    @PatchMapping("/disciplines/{id}/archive")
    @Transactional
    public DisciplineResponse archiveDiscipline(@org.springframework.security.core.annotation.AuthenticationPrincipal Jwt jwt, @PathVariable UUID id) {
        DisciplineEntity row = findDiscipline(id, userId(jwt)); row.archive(); return DisciplineResponse.from(row);
    }

    @PatchMapping("/disciplines/{id}/restore")
    @Transactional
    public DisciplineResponse restoreDiscipline(@org.springframework.security.core.annotation.AuthenticationPrincipal Jwt jwt, @PathVariable UUID id) {
        DisciplineEntity row = findDiscipline(id, userId(jwt));
        if ("ARCHIVED".equals(row.getSemesterStatus())) throw new ResponseStatusException(HttpStatus.CONFLICT, "Restaure o semestre antes de restaurar esta disciplina.");
        row.restore(); return DisciplineResponse.from(row);
    }

    private static void validateDates(LocalDate startsOn, LocalDate endsOn) {
        if (endsOn.isBefore(startsOn)) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "A data final precisa ser igual ou posterior à data inicial.");
    }
    private static UUID userId(Jwt jwt) { return UUID.fromString(jwt.getSubject()); }
    private UserEntity findUser(UUID id) { return users.findById(id).orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Conta não encontrada.")); }
    private SemesterEntity findSemester(UUID id, UUID userId) { return semesters.findByIdAndUser_Id(id, userId).orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Semestre não encontrado.")); }
    private DisciplineEntity findDiscipline(UUID id, UUID userId) { return disciplines.findByIdAndUser_Id(id, userId).orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Disciplina não encontrada.")); }

    public record SemesterRequest(@NotBlank @Size(max = 100) String name, @NotNull LocalDate startsOn, @NotNull LocalDate endsOn) { }
    public record DisciplineRequest(@NotNull UUID semesterId, @NotBlank @Size(max = 140) String name,
                                    @Size(max = 140) String professor, @Min(1) @Max(2000) Integer workloadHours,
                                    @NotBlank @Pattern(regexp = "#[0-9A-Fa-f]{6}") String color,
                                    @Size(max = 120) String location, @Size(max = 10000) String description,
                                    @Size(max = 10000) String objectives) { }
    public record SemesterResponse(UUID id, String name, LocalDate startsOn, LocalDate endsOn, String status) {
        static SemesterResponse from(SemesterEntity entity) { return new SemesterResponse(entity.getId(), entity.getName(), entity.getStartsOn(), entity.getEndsOn(), entity.getStatus()); }
    }
    public record DisciplineResponse(UUID id, UUID semesterId, String name, String professor, Integer workloadHours,
                                     String color, String location, String description, String objectives, boolean archived) {
        static DisciplineResponse from(DisciplineEntity entity) { return new DisciplineResponse(entity.getId(), entity.getSemesterId(), entity.getName(), entity.getProfessor(), entity.getWorkloadHours(), entity.getColor(), entity.getLocation(), entity.getDescription(), entity.getObjectives(), entity.isArchived()); }
    }
}
