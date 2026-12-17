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

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/assessments")
public class AssessmentController {
    private final AssessmentRepository assessments;
    private final UserRepository users;
    private final DisciplineRepository disciplines;

    public AssessmentController(AssessmentRepository assessments, UserRepository users, DisciplineRepository disciplines) {
        this.assessments = assessments;
        this.users = users;
        this.disciplines = disciplines;
    }

    @GetMapping
    @Transactional(readOnly = true)
    public List<AssessmentResponse> list(@org.springframework.security.core.annotation.AuthenticationPrincipal Jwt jwt,
                                         @RequestParam(required = false) UUID disciplineId,
                                         @RequestParam(defaultValue = "false") boolean includeArchived,
                                         @RequestParam(required = false) String status) {
        UUID userId = userId(jwt);
        List<AssessmentEntity> rows = disciplineId == null
                ? assessments.findAllByUser_IdOrderByDueDateAsc(userId)
                : assessments.findAllByUser_IdAndDiscipline_IdOrderByDueDateAsc(userId, disciplineId);
        return rows.stream().filter(row -> includeArchived || !row.isArchived())
                .filter(row -> status == null || status.isBlank() || row.getStatus().equals(status))
                .map(AssessmentResponse::from).toList();
    }

    @PostMapping
    @Transactional
    @ResponseStatus(HttpStatus.CREATED)
    public AssessmentResponse create(@org.springframework.security.core.annotation.AuthenticationPrincipal Jwt jwt,
                                     @Valid @RequestBody AssessmentRequest request) {
        UUID userId = userId(jwt);
        AssessmentEntity row = new AssessmentEntity(findUser(userId), findDiscipline(request.disciplineId(), userId),
                request.title(), request.kind(), request.description(), request.dueDate(), request.dueTime(),
                request.weight(), request.grade(), request.gradeScale(), request.status(), request.priority(), request.contents());
        return AssessmentResponse.from(assessments.save(row));
    }

    @PutMapping("/{id}")
    @Transactional
    public AssessmentResponse update(@org.springframework.security.core.annotation.AuthenticationPrincipal Jwt jwt,
                                    @PathVariable UUID id, @Valid @RequestBody AssessmentRequest request) {
        UUID userId = userId(jwt);
        AssessmentEntity row = findAssessment(id, userId);
        row.update(findDiscipline(request.disciplineId(), userId), request.title(), request.kind(), request.description(),
                request.dueDate(), request.dueTime(), request.weight(), request.grade(), request.gradeScale(),
                request.status(), request.priority(), request.contents());
        return AssessmentResponse.from(row);
    }

    @PatchMapping("/{id}/archive")
    @Transactional
    public AssessmentResponse archive(@org.springframework.security.core.annotation.AuthenticationPrincipal Jwt jwt,
                                      @PathVariable UUID id, @RequestParam boolean value) {
        AssessmentEntity row = findAssessment(id, userId(jwt));
        row.setArchived(value);
        return AssessmentResponse.from(row);
    }

    @DeleteMapping("/{id}")
    @Transactional
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@org.springframework.security.core.annotation.AuthenticationPrincipal Jwt jwt, @PathVariable UUID id) {
        assessments.delete(findAssessment(id, userId(jwt)));
    }

    private UserEntity findUser(UUID id) {
        return users.findById(id).orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Conta não encontrada."));
    }
    private AssessmentEntity findAssessment(UUID id, UUID userId) {
        return assessments.findByIdAndUser_Id(id, userId).orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Avaliação não encontrada."));
    }
    private DisciplineEntity findDiscipline(UUID id, UUID userId) {
        return id == null ? null : disciplines.findByIdAndUser_Id(id, userId).orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Disciplina não encontrada."));
    }
    private static UUID userId(Jwt jwt) { return UUID.fromString(jwt.getSubject()); }

    public record AssessmentRequest(@NotBlank @Size(max = 200) String title,
                                    @NotBlank @Pattern(regexp = "EXAM|WORK|EXERCISE|PROJECT|READING|OTHER") String kind,
                                    @Size(max = 10000) String description,
                                    LocalDate dueDate,
                                    LocalTime dueTime,
                                    @DecimalMin("0.00") @DecimalMax("100.00") BigDecimal weight,
                                    @DecimalMin("0.00") BigDecimal grade,
                                    @DecimalMin(value = "0.01") BigDecimal gradeScale,
                                    @NotBlank @Pattern(regexp = "PLANNED|IN_PROGRESS|COMPLETED|CANCELLED") String status,
                                    @NotBlank @Pattern(regexp = "LOW|MEDIUM|HIGH") String priority,
                                    @Size(max = 10000) String contents,
                                    UUID disciplineId) { }

    public record AssessmentResponse(UUID id, UUID disciplineId, String disciplineName, String title, String kind,
                                     String description, LocalDate dueDate, LocalTime dueTime, BigDecimal weight,
                                     BigDecimal grade, BigDecimal gradeScale, String status, String priority,
                                     String contents, boolean archived, Instant createdAt, Instant updatedAt) {
        static AssessmentResponse from(AssessmentEntity entity) {
            return new AssessmentResponse(entity.getId(), entity.getDisciplineId(), entity.getDisciplineName(),
                    entity.getTitle(), entity.getKind(), entity.getDescription(), entity.getDueDate(), entity.getDueTime(),
                    entity.getWeight(), entity.getGrade(), entity.getGradeScale(), entity.getStatus(), entity.getPriority(),
                    entity.getContents(), entity.isArchived(), entity.getCreatedAt(), entity.getUpdatedAt());
        }
    }
}
