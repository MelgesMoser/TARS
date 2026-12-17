package app.tars.api.university;

import app.tars.api.security.UserEntity;
import jakarta.persistence.*;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.annotations.UuidGenerator;
import org.hibernate.type.SqlTypes;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.UUID;

@Entity
@Table(name = "assessments", indexes = {
        @Index(name = "idx_assessments_user_due", columnList = "user_id, due_date"),
        @Index(name = "idx_assessments_user_discipline", columnList = "user_id, discipline_id"),
        @Index(name = "idx_assessments_user_status", columnList = "user_id, status")
})
public class AssessmentEntity {
    @Id @UuidGenerator @JdbcTypeCode(SqlTypes.CHAR)
    @Column(length = 36, nullable = false, updatable = false)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "user_id", nullable = false, columnDefinition = "CHAR(36)")
    @JdbcTypeCode(SqlTypes.CHAR)
    private UserEntity user;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "discipline_id", columnDefinition = "CHAR(36)")
    @JdbcTypeCode(SqlTypes.CHAR)
    private DisciplineEntity discipline;

    @Column(nullable = false, length = 200) private String title;
    @Column(nullable = false, length = 24) private String kind;
    @Column(columnDefinition = "TEXT") private String description;
    @Column(name = "due_date") private LocalDate dueDate;
    @Column(name = "due_time") private LocalTime dueTime;
    @Column(precision = 7, scale = 2) private BigDecimal weight;
    @Column(precision = 7, scale = 2) private BigDecimal grade;
    @Column(name = "grade_scale", precision = 7, scale = 2) private BigDecimal gradeScale;
    @Column(nullable = false, length = 24) private String status;
    @Column(nullable = false, length = 16) private String priority;
    @Column(columnDefinition = "TEXT") private String contents;
    @Column(nullable = false) private boolean archived;
    @Column(name = "created_at", nullable = false, updatable = false) private Instant createdAt;
    @Column(name = "updated_at", nullable = false) private Instant updatedAt;

    protected AssessmentEntity() { }

    public AssessmentEntity(UserEntity user, DisciplineEntity discipline, String title, String kind, String description,
                            LocalDate dueDate, LocalTime dueTime, BigDecimal weight, BigDecimal grade,
                            BigDecimal gradeScale, String status, String priority, String contents) {
        this.user = user;
        update(discipline, title, kind, description, dueDate, dueTime, weight, grade, gradeScale, status, priority, contents);
    }

    @PrePersist void beforeInsert() { Instant now = Instant.now(); createdAt = now; updatedAt = now; }
    @PreUpdate void beforeUpdate() { updatedAt = Instant.now(); }

    public void update(DisciplineEntity discipline, String title, String kind, String description, LocalDate dueDate,
                       LocalTime dueTime, BigDecimal weight, BigDecimal grade, BigDecimal gradeScale,
                       String status, String priority, String contents) {
        this.discipline = discipline;
        this.title = title.trim();
        this.kind = kind;
        this.description = clean(description);
        this.dueDate = dueDate;
        this.dueTime = dueTime;
        this.weight = weight;
        this.grade = grade;
        this.gradeScale = gradeScale;
        this.status = status;
        this.priority = priority;
        this.contents = clean(contents);
    }

    public void setArchived(boolean archived) { this.archived = archived; }
    private static String clean(String value) { return value == null || value.isBlank() ? null : value.trim(); }
    public UUID getId() { return id; }
    public UUID getDisciplineId() { return discipline == null ? null : discipline.getId(); }
    public String getDisciplineName() { return discipline == null ? null : discipline.getName(); }
    public String getTitle() { return title; }
    public String getKind() { return kind; }
    public String getDescription() { return description; }
    public LocalDate getDueDate() { return dueDate; }
    public LocalTime getDueTime() { return dueTime; }
    public BigDecimal getWeight() { return weight; }
    public BigDecimal getGrade() { return grade; }
    public BigDecimal getGradeScale() { return gradeScale; }
    public String getStatus() { return status; }
    public String getPriority() { return priority; }
    public String getContents() { return contents; }
    public boolean isArchived() { return archived; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
}
