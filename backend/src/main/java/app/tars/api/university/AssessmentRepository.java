package app.tars.api.university;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface AssessmentRepository extends JpaRepository<AssessmentEntity, UUID> {
    List<AssessmentEntity> findAllByUser_IdOrderByDueDateAsc(UUID userId);
    List<AssessmentEntity> findAllByUser_IdAndDiscipline_IdOrderByDueDateAsc(UUID userId, UUID disciplineId);
    Optional<AssessmentEntity> findByIdAndUser_Id(UUID id, UUID userId);
}
