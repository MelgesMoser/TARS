package app.tars.api.notes;

import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface NoteRepository extends JpaRepository<NoteEntity, UUID> {
    List<NoteEntity> findAllByUser_IdAndArchivedOrderByPinnedDescUpdatedAtDesc(UUID userId, boolean archived);
    List<NoteEntity> findAllByUser_IdAndDiscipline_IdAndArchivedOrderByPinnedDescUpdatedAtDesc(UUID userId, UUID disciplineId, boolean archived);
    Optional<NoteEntity> findByIdAndUser_Id(UUID id, UUID userId);
}
