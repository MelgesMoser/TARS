package app.tars.api.university;

import app.tars.api.security.UserEntity;
import jakarta.persistence.*;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.annotations.UuidGenerator;
import org.hibernate.type.SqlTypes;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "disciplines", indexes = {
        @Index(name = "idx_disciplines_user_semester", columnList = "user_id, semester_id"),
        @Index(name = "idx_disciplines_user_archived", columnList = "user_id, archived")
})
public class DisciplineEntity {
    @Id @UuidGenerator @JdbcTypeCode(SqlTypes.CHAR)
    @Column(length = 36, nullable = false, updatable = false)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "user_id", nullable = false, columnDefinition = "CHAR(36)")
    @JdbcTypeCode(SqlTypes.CHAR)
    private UserEntity user;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "semester_id", nullable = false, columnDefinition = "CHAR(36)")
    @JdbcTypeCode(SqlTypes.CHAR)
    private SemesterEntity semester;

    @Column(nullable = false, length = 140) private String name;
    @Column(length = 140) private String professor;
    @Column(name = "workload_hours") private Integer workloadHours;
    @Column(nullable = false, length = 24) private String color;
    @Column(length = 120) private String location;
    @Column(columnDefinition = "TEXT") private String description;
    @Column(columnDefinition = "TEXT") private String objectives;
    @Column(nullable = false) private boolean archived;
    @Column(name = "created_at", nullable = false, updatable = false) private Instant createdAt;
    @Column(name = "updated_at", nullable = false) private Instant updatedAt;

    protected DisciplineEntity() { }
    public DisciplineEntity(UserEntity user, SemesterEntity semester, String name, String professor, Integer workloadHours,
                            String color, String location, String description, String objectives) {
        this.user = user; this.semester = semester; update(name, professor, workloadHours, color, location, description, objectives);
    }
    @PrePersist void beforeInsert() { Instant now = Instant.now(); createdAt = now; updatedAt = now; }
    @PreUpdate void beforeUpdate() { updatedAt = Instant.now(); }
    public void update(String name, String professor, Integer workloadHours, String color, String location, String description, String objectives) {
        this.name = name.trim(); this.professor = clean(professor); this.workloadHours = workloadHours;
        this.color = color; this.location = clean(location); this.description = clean(description); this.objectives = clean(objectives);
    }
    public void moveTo(SemesterEntity semester) { this.semester = semester; }
    private static String clean(String value) { return value == null || value.isBlank() ? null : value.trim(); }
    public void archive() { archived = true; }
    public void restore() { archived = false; }
    public UUID getId() { return id; }
    public String getName() { return name; }
    public String getProfessor() { return professor; }
    public Integer getWorkloadHours() { return workloadHours; }
    public String getColor() { return color; }
    public String getLocation() { return location; }
    public String getDescription() { return description; }
    public String getObjectives() { return objectives; }
    public boolean isArchived() { return archived; }
    public UUID getSemesterId() { return semester.getId(); }
    public String getSemesterStatus() { return semester.getStatus(); }
}
