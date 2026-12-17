package app.tars.api;

import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import java.util.regex.Matcher;
import java.util.regex.Pattern;

import static org.hamcrest.Matchers.hasSize;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class AccountAndUniversityApiTest {
    @Autowired MockMvc mvc;

    @Test
    void registersPersistsProfileAndIsolatesUniversityDataByAccount() throws Exception {
        Session mel = register("mel@example.com", "Melges Moser");
        mvc.perform(get("/api/account/profile").header("Authorization", "Bearer " + mel.accessToken))
                .andExpect(status().isOk()).andExpect(jsonPath("$.email").value("mel@example.com"));

        mvc.perform(put("/api/account/profile").header("Authorization", "Bearer " + mel.accessToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"displayName\":\"Laura Melges\",\"course\":\"Engenharia\",\"institution\":\"Universidade TARS\",\"avatarUrl\":null}"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.displayName").value("Laura Melges"))
                .andExpect(jsonPath("$.course").value("Engenharia"));

        MvcResult semesterResult = mvc.perform(post("/api/university/semesters").header("Authorization", "Bearer " + mel.accessToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"2026/2\",\"startsOn\":\"2026-08-01\",\"endsOn\":\"2026-12-20\"}"))
                .andExpect(status().isCreated()).andExpect(jsonPath("$.status").value("ACTIVE")).andReturn();
        String semesterId = capture(semesterResult.getResponse().getContentAsString(), "id");

        MvcResult disciplineResult = mvc.perform(post("/api/university/disciplines").header("Authorization", "Bearer " + mel.accessToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(("{\"semesterId\":\"%s\",\"name\":\"Arquitetura de Software\",\"professor\":\"Prof. Ana\",\"workloadHours\":80,\"color\":\"#BA74EB\",\"location\":\"Sala 12\",\"description\":\"Camadas e integração\",\"objectives\":\"Modelar sistemas\"}").formatted(semesterId)))
                .andExpect(status().isCreated()).andExpect(jsonPath("$.name").value("Arquitetura de Software")).andReturn();
        String disciplineId = capture(disciplineResult.getResponse().getContentAsString(), "id");

        String noteContent = "\"content\":{\"type\":\"doc\",\"content\":[{\"type\":\"paragraph\",\"content\":[{\"type\":\"text\",\"text\":\"Resumo de arquitetura\"}]}]}";
        MvcResult noteResult = mvc.perform(post("/api/notes").header("Authorization", "Bearer " + mel.accessToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(("{\"title\":\"Camadas\",\"disciplineId\":\"%s\",\"tags\":[\"prova\"],%s}").formatted(disciplineId, noteContent)))
                .andExpect(status().isCreated()).andExpect(jsonPath("$.version").value(0)).andReturn();
        String noteId = capture(noteResult.getResponse().getContentAsString(), "id");
        mvc.perform(put("/api/notes/{id}", noteId).header("Authorization", "Bearer " + mel.accessToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(("{\"title\":\"Camadas revisadas\",\"disciplineId\":\"%s\",\"version\":0,%s}").formatted(disciplineId, noteContent)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.version").value(1));
        mvc.perform(put("/api/notes/{id}", noteId).header("Authorization", "Bearer " + mel.accessToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(("{\"title\":\"Camadas antigas\",\"disciplineId\":\"%s\",\"version\":0,%s}").formatted(disciplineId, noteContent)))
                .andExpect(status().isConflict());

        Session other = register("other@example.com", "Outra Conta");
        mvc.perform(get("/api/university/disciplines").header("Authorization", "Bearer " + other.accessToken))
                .andExpect(status().isOk()).andExpect(jsonPath("$", hasSize(0)));
        mvc.perform(get("/api/notes").header("Authorization", "Bearer " + other.accessToken))
                .andExpect(status().isOk()).andExpect(jsonPath("$", hasSize(0)));
        mvc.perform(get("/api/university/disciplines").header("Authorization", "Bearer " + mel.accessToken))
                .andExpect(status().isOk()).andExpect(jsonPath("$", hasSize(1)));

        MvcResult refreshed = mvc.perform(post("/api/auth/refresh").cookie(mel.refreshCookie))
                .andExpect(status().isOk()).andExpect(jsonPath("$.tokenType").value("Bearer")).andReturn();
        Cookie rotated = refreshed.getResponse().getCookie("tars_refresh");
        mvc.perform(post("/api/auth/refresh").cookie(mel.refreshCookie)).andExpect(status().isUnauthorized());
        mvc.perform(post("/api/auth/refresh").cookie(rotated)).andExpect(status().isOk());
    }

    private Session register(String email, String name) throws Exception {
        MvcResult result = mvc.perform(post("/api/auth/register").contentType(MediaType.APPLICATION_JSON)
                        .content(("{\"email\":\"%s\",\"password\":\"a-strong-password\",\"displayName\":\"%s\"}").formatted(email, name)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.user.email").value(email)).andReturn();
        Cookie cookie = result.getResponse().getCookie("tars_refresh");
        if (cookie == null || !cookie.isHttpOnly()) throw new AssertionError("Refresh token must be stored in an HttpOnly cookie");
        if (!result.getResponse().getHeader("Set-Cookie").contains("Max-Age=2592000")) throw new AssertionError("Refresh session should persist for 30 days");
        return new Session(capture(result.getResponse().getContentAsString(), "accessToken"), cookie);
    }

    private static String capture(String json, String field) {
        Matcher matcher = Pattern.compile("\\\"" + Pattern.quote(field) + "\\\":\\\"([^\\\"]+)\\\"").matcher(json);
        if (!matcher.find()) throw new AssertionError("Missing field: " + field);
        return matcher.group(1);
    }

    private record Session(String accessToken, Cookie refreshCookie) { }
}
