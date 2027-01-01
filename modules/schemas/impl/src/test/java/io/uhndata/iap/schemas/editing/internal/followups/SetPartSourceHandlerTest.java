/*
 * Copyright 2026 DATA @ UHN. See the NOTICE file
 * distributed with this work for additional information
 * regarding copyright ownership.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */
package io.uhndata.iap.schemas.editing.internal.followups;

import java.util.List;
import java.util.Map;

import javax.jcr.Session;
import javax.jcr.version.VersionManager;

import org.apache.sling.testing.mock.sling.ResourceResolverType;
import org.apache.sling.testing.mock.sling.junit5.SlingContext;
import org.apache.sling.testing.mock.sling.junit5.SlingContextExtension;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;

import io.uhndata.iap.tags.models.Taggable;
import io.uhndata.iap.workflows.api.InvalidPayloadException;
import io.uhndata.iap.workflows.api.WorkflowDefinitionException;
import io.uhndata.iap.workflows.testing.RecordingTaskContext;
import io.uhndata.iap.workflows.testing.RecordingTaskContext.RecordedRole;

import static io.uhndata.iap.schemas.editing.internal.followups.FollowUpFixture.AMENDMENT;
import static io.uhndata.iap.schemas.editing.internal.followups.FollowUpFixture.OLD_STUDY;
import static io.uhndata.iap.schemas.editing.internal.followups.FollowUpFixture.STUDY;
import static io.uhndata.iap.schemas.editing.internal.followups.FollowUpFixture.STUDY_SCHEMA;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;

/**
 * Unit tests for {@link SetPartSourceHandler}: which versions of the original a part is linked to, and what it refuses.
 *
 * @version $Id$
 * @since 0.1.0
 */
@ExtendWith(SlingContextExtension.class)
class SetPartSourceHandlerTest
{
    private static final String ARMS = "/form/arms";

    private static final String GROUPS = "/form/groups";

    private static final String START = "/form/start";

    private final SlingContext context = new SlingContext(ResourceResolverType.JCR_OAK);

    private final SetPartSourceHandler handler = new SetPartSourceHandler();

    private FollowUpFixture fixture;

    @BeforeEach
    void setUp() throws Exception
    {
        this.fixture = new FollowUpFixture(this.context);
        this.fixture.question(AMENDMENT, "arms", "long");
        this.fixture.question(OLD_STUDY, "arms", "long");
        this.fixture.question(STUDY, "arms", "long");
        this.fixture.question(STUDY, "groups", "long");
        this.fixture.question(STUDY, "start", "date");
    }

    @Test
    void hasItsAdvertisedName()
    {
        assertEquals("setPartSource", this.handler.getName());
    }

    @Test
    void linksThePartToTheMatchingOneOfEveryPublishedVersion() throws Exception
    {
        final RecordingTaskContext task = this.startFrom(STUDY + ARMS);

        assertEquals(List.of(OLD_STUDY + ARMS, STUDY + ARMS), this.fixture.sourcesOf(AMENDMENT + ARMS));
        assertEquals(List.of(new RecordedRole(AMENDMENT + ARMS, "starts from " + STUDY + ARMS)), task.getRoles());
    }

    @Test
    void replacesWhatThePartStartedFrom() throws Exception
    {
        this.fixture.question(OLD_STUDY, "groups", "long");
        this.startFrom(STUDY + ARMS);

        this.startFrom(STUDY + GROUPS);

        assertEquals(List.of(OLD_STUDY + GROUPS, STUDY + GROUPS), this.fixture.sourcesOf(AMENDMENT + ARMS));
    }

    @Test
    void keepsTheLinkIntoAVersionWhereNothingMatches() throws Exception
    {
        this.startFrom(STUDY + ARMS);

        this.startFrom(STUDY + GROUPS);

        assertEquals(List.of(OLD_STUDY + ARMS, STUDY + GROUPS), this.fixture.sourcesOf(AMENDMENT + ARMS));
    }

    @Test
    void keepsTheLinkIntoAVersionWhereTheMatchTakesAnotherAnswer() throws Exception
    {
        this.fixture.question(OLD_STUDY, "groups", "text");
        this.startFrom(STUDY + ARMS);

        this.startFrom(STUDY + GROUPS);

        assertEquals(List.of(OLD_STUDY + ARMS, STUDY + GROUPS), this.fixture.sourcesOf(AMENDMENT + ARMS));
    }

    @Test
    void leavesDraftsForTheirPublishing() throws Exception
    {
        this.fixture.version(this.fixture.get(STUDY_SCHEMA), "v3", "draft");
        this.fixture.question(STUDY_SCHEMA + "/v3", "arms", "long");

        this.startFrom(STUDY + ARMS);

        assertEquals(List.of(OLD_STUDY + ARMS, STUDY + ARMS), this.fixture.sourcesOf(AMENDMENT + ARMS));
    }

    @Test
    void leavesTheDraftsOfARetiredSchemaToo() throws Exception
    {
        this.fixture.version(this.fixture.get(STUDY_SCHEMA), "v3", "draft");
        this.fixture.question(STUDY_SCHEMA + "/v3", "arms", "long");
        this.fixture.get(STUDY_SCHEMA).adaptTo(Taggable.class).tag("retired");
        this.context.resourceResolver().commit();

        this.startFrom(STUDY + ARMS);

        assertEquals(List.of(OLD_STUDY + ARMS, STUDY + ARMS), this.fixture.sourcesOf(AMENDMENT + ARMS));
    }

    @Test
    void clearsEveryLinkIntoTheSchemaAndNoOther() throws Exception
    {
        this.fixture.version(this.fixture.schemas().schema("trial"), "v1", "active");
        this.fixture.question("/Schemas/trial/v1", "arms", "long");
        this.fixture.carryOver(AMENDMENT + ARMS, "/Schemas/trial/v1" + ARMS);
        this.fixture.carryOver(AMENDMENT + ARMS, OLD_STUDY + ARMS);
        this.fixture.carryOver(AMENDMENT + ARMS, STUDY + GROUPS);

        final RecordingTaskContext task = this.send(Map.of("original", STUDY_SCHEMA));

        assertEquals(List.of("/Schemas/trial/v1" + ARMS), this.fixture.sourcesOf(AMENDMENT + ARMS));
        assertEquals(List.of(new RecordedRole(AMENDMENT + ARMS, "starts from nothing in " + STUDY_SCHEMA)),
            task.getRoles());
    }

    @Test
    void linksAPartOfAVersionThatIsCheckedIn() throws Exception
    {
        final VersionManager versions =
            this.context.resourceResolver().adaptTo(Session.class).getWorkspace().getVersionManager();
        versions.checkin(AMENDMENT);

        this.startFrom(STUDY + GROUPS);
        this.startFrom(STUDY + ARMS);

        assertEquals(List.of(OLD_STUDY + ARMS, STUDY + ARMS), this.fixture.sourcesOf(AMENDMENT + ARMS));
        assertFalse(versions.isCheckedOut(AMENDMENT));
    }

    @Test
    void needsALiveSchemaToStartFrom() throws Exception
    {
        this.context.create().resource("/Archive");
        this.fixture.move("/Schemas/amendment", "/Archive/amendment");

        assertEquals("The original is required", this.refusalOf(Map.of("source", STUDY + ARMS), STUDY + GROUPS));
        for (final String path : List.of("/Schemas/none", STUDY, "/Archive/amendment",
            "/Schemas/../Archive/amendment")) {
            assertEquals("There is no schema at " + path, this.refusalOf(Map.of("original", path), STUDY + GROUPS));
        }
    }

    @Test
    void refusesAPartOutsideTheActiveVersion()
    {
        assertEquals("There is no part at " + OLD_STUDY + ARMS + " in the active version of " + STUDY_SCHEMA,
            this.refusalOf(Map.of("original", STUDY_SCHEMA, "source", OLD_STUDY + ARMS), AMENDMENT + ARMS));
    }

    @Test
    void refusesAPartOfASchemaWithNoActiveVersion() throws Exception
    {
        this.fixture.get(STUDY).adaptTo(Taggable.class).untag("active");

        assertEquals("No version of " + STUDY_SCHEMA + " is active",
            this.refusalOf(Map.of("original", STUDY_SCHEMA, "source", STUDY + ARMS), AMENDMENT + ARMS));
    }

    @Test
    void refusesAPartThatTakesAnotherKindOfAnswer()
    {
        assertEquals("This part cannot start from " + STUDY + START + ", which takes another kind of answer",
            this.refusalOf(Map.of("original", STUDY_SCHEMA, "source", STUDY + START), AMENDMENT + ARMS));
    }

    @Test
    void refusesToHaveAPartOfATypeThatDoesNotCarryOverStartFromAnother()
    {
        assertEquals("A part of this type cannot start from another",
            this.refusalOf(Map.of("original", STUDY_SCHEMA, "source", STUDY + "/form"), AMENDMENT + "/form"));
    }

    @Test
    void refusesWhatTheLinkTypeDoesNotAccept() throws Exception
    {
        this.fixture.acceptSourcesOnlyOf("sch:Requirement");

        assertEquals("Cannot link " + AMENDMENT + ARMS + " to ",
            this.refusalOf(Map.of("original", STUDY_SCHEMA, "source", STUDY + ARMS), AMENDMENT + ARMS)
                .substring(0, ("Cannot link " + AMENDMENT + ARMS + " to ").length()));
    }

    @Test
    void appliesToSchemaPartsOnly()
    {
        final RecordingTaskContext task = this.task(AMENDMENT, Map.of("original", STUDY_SCHEMA));

        assertThrows(WorkflowDefinitionException.class, () -> this.handler.execute(task));
    }

    private RecordingTaskContext startFrom(final String source) throws Exception
    {
        return this.send(Map.of("original", STUDY_SCHEMA, "source", source));
    }

    private RecordingTaskContext send(final Map<String, Object> payload) throws Exception
    {
        final RecordingTaskContext task = this.task(AMENDMENT + ARMS, payload);
        this.handler.execute(task);
        this.context.resourceResolver().commit();
        return task;
    }

    private String refusalOf(final Map<String, Object> payload, final String part)
    {
        final RecordingTaskContext task = this.task(part, payload);
        return assertThrows(InvalidPayloadException.class, () -> this.handler.execute(task)).getMessage();
    }

    private RecordingTaskContext task(final String host, final Map<String, Object> payload)
    {
        return RecordingTaskContext.aimedAt(this.fixture.get(host))
            .forEvent("startFrom", payload)
            .resolvingThrough(this.context.resourceResolver())
            .build();
    }
}
