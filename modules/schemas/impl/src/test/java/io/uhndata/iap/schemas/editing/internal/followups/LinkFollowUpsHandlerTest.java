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

import org.apache.sling.api.resource.Resource;
import org.apache.sling.testing.mock.sling.ResourceResolverType;
import org.apache.sling.testing.mock.sling.junit5.SlingContext;
import org.apache.sling.testing.mock.sling.junit5.SlingContextExtension;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;

import io.uhndata.iap.workflows.api.InvalidPayloadException;
import io.uhndata.iap.workflows.api.WorkflowDefinitionException;
import io.uhndata.iap.workflows.testing.RecordingTaskContext;
import io.uhndata.iap.workflows.testing.RecordingTaskContext.RecordedRole;

import static io.uhndata.iap.schemas.editing.internal.followups.FollowUpFixture.AMENDMENT;
import static io.uhndata.iap.schemas.editing.internal.followups.FollowUpFixture.OLD_STUDY;
import static io.uhndata.iap.schemas.editing.internal.followups.FollowUpFixture.STUDY;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Unit tests for {@link LinkFollowUpsHandler}: which parts of a follow-up start from a new version of the original.
 *
 * @version $Id$
 * @since 0.1.0
 */
@ExtendWith(SlingContextExtension.class)
class LinkFollowUpsHandlerTest
{
    private static final String ARMS = "/form/arms";

    private static final String PLANNED = "/form/planned";

    private final SlingContext context = new SlingContext(ResourceResolverType.JCR_OAK);

    private final LinkFollowUpsHandler handler = new LinkFollowUpsHandler();

    private FollowUpFixture fixture;

    @BeforeEach
    void setUp() throws Exception
    {
        this.fixture = new FollowUpFixture(this.context);
        for (final String version : List.of(OLD_STUDY, STUDY, AMENDMENT)) {
            this.fixture.question(version, "arms", "long");
        }
    }

    @Test
    void hasItsAdvertisedName()
    {
        assertEquals("linkFollowUps", this.handler.getName());
    }

    @Test
    void linksAPartToTheOneAtTheSamePlaceInTheNewVersion() throws Exception
    {
        this.fixture.carryOver(AMENDMENT + ARMS, OLD_STUDY + ARMS);

        final RecordingTaskContext task = this.linkFollowUpsTo(STUDY);

        // The old link stays, for the submissions filed against the old version
        assertEquals(List.of(OLD_STUDY + ARMS, STUDY + ARMS), this.fixture.sourcesOf(AMENDMENT + ARMS));
        assertEquals(List.of(new RecordedRole(AMENDMENT, "linked to " + STUDY)), task.getRoles());
    }

    @Test
    void followsTheOriginalsPlaceRatherThanTheFollowUps() throws Exception
    {
        this.fixture.question(AMENDMENT, "planned", "long");
        this.fixture.carryOver(AMENDMENT + PLANNED, OLD_STUDY + ARMS);

        this.linkFollowUpsTo(STUDY);

        assertEquals(List.of(OLD_STUDY + ARMS, STUDY + ARMS), this.fixture.sourcesOf(AMENDMENT + PLANNED));
    }

    @Test
    void leavesAPartWhoseSourceIsGoneFromTheNewVersion() throws Exception
    {
        this.fixture.question(OLD_STUDY, "dropped", "long");
        this.fixture.carryOver(AMENDMENT + ARMS, OLD_STUDY + "/form/dropped");

        final RecordingTaskContext task = this.linkFollowUpsTo(STUDY);

        assertEquals(List.of(OLD_STUDY + "/form/dropped"), this.fixture.sourcesOf(AMENDMENT + ARMS));
        assertEquals(List.of(), task.getRoles());
    }

    @Test
    void leavesAPartWhoseSourceNowTakesAnotherKindOfAnswer() throws Exception
    {
        this.fixture.question(OLD_STUDY, "start", "date");
        this.fixture.question(STUDY, "start", "text");
        this.fixture.carryOver(AMENDMENT + ARMS, OLD_STUDY + "/form/start");

        this.linkFollowUpsTo(STUDY);

        assertEquals(List.of(OLD_STUDY + "/form/start"), this.fixture.sourcesOf(AMENDMENT + ARMS));
    }

    @Test
    void leavesAPartWhoseSourceIsNowAnotherKindOfPart() throws Exception
    {
        this.fixture.question(OLD_STUDY, "details", "text");
        this.fixture.schemas().create(STUDY + "/form", "details", "sch:Section", Map.of("title", "Details"));
        this.fixture.carryOver(AMENDMENT + ARMS, OLD_STUDY + "/form/details");

        this.linkFollowUpsTo(STUDY);

        assertEquals(List.of(OLD_STUDY + "/form/details"), this.fixture.sourcesOf(AMENDMENT + ARMS));
    }

    @Test
    void keepsTheLinkAPartAlreadyHasIntoTheVersion() throws Exception
    {
        this.fixture.question(STUDY, "groups", "long");
        this.fixture.carryOver(AMENDMENT + ARMS, OLD_STUDY + ARMS);
        this.fixture.carryOver(AMENDMENT + ARMS, STUDY + "/form/groups");

        this.linkFollowUpsTo(STUDY);

        assertEquals(List.of(OLD_STUDY + ARMS, STUDY + "/form/groups"), this.fixture.sourcesOf(AMENDMENT + ARMS));
    }

    @Test
    void prefersThePlaceInTheNewestOfTheOtherVersions() throws Exception
    {
        this.assertTheSecondDecides("a", "b");
    }

    @Test
    void prefersTheNewestVersionWhateverItsName() throws Exception
    {
        // The repository lists a schema's versions in an order of its own, which one of these two tests goes against
        this.assertTheSecondDecides("b", "a");
    }

    @Test
    void doesNotBringBackAChoiceThatWasReplaced() throws Exception
    {
        this.fixture.question(STUDY, "groups", "long");
        this.fixture.carryOver(AMENDMENT + ARMS, OLD_STUDY + ARMS);
        this.fixture.carryOver(AMENDMENT + ARMS, STUDY + "/form/groups");
        this.fixture.waitForTheClock();
        this.fixture.version(this.fixture.get(FollowUpFixture.STUDY_SCHEMA), "v3", "active");
        this.fixture.question("/Schemas/study/v3", "arms", "long");

        this.linkFollowUpsTo("/Schemas/study/v3");

        assertEquals(List.of(OLD_STUDY + ARMS, STUDY + "/form/groups"), this.fixture.sourcesOf(AMENDMENT + ARMS));
    }

    @Test
    void leavesAPartOfATypeThatDoesNotCarryOver() throws Exception
    {
        this.fixture.carryOver(AMENDMENT + "/form", OLD_STUDY + "/form");

        this.linkFollowUpsTo(STUDY);

        assertEquals(List.of(OLD_STUDY + "/form"), this.fixture.sourcesOf(AMENDMENT + "/form"));
    }

    @Test
    void linksAPartOfAFollowUpThatIsCheckedIn() throws Exception
    {
        this.fixture.carryOver(AMENDMENT + ARMS, OLD_STUDY + ARMS);
        final VersionManager versions =
            this.context.resourceResolver().adaptTo(Session.class).getWorkspace().getVersionManager();
        versions.checkin(AMENDMENT);

        this.linkFollowUpsTo(STUDY);

        assertEquals(List.of(OLD_STUDY + ARMS, STUDY + ARMS), this.fixture.sourcesOf(AMENDMENT + ARMS));
        assertFalse(versions.isCheckedOut(AMENDMENT));
    }

    @Test
    void saysWhichPartsTheLinkTypeDoesNotAccept() throws Exception
    {
        this.fixture.carryOver(AMENDMENT + ARMS, OLD_STUDY + ARMS);
        this.fixture.acceptSourcesOnlyOf("sch:Requirement");
        final RecordingTaskContext task = this.taskOn(STUDY);

        final InvalidPayloadException refusal =
            assertThrows(InvalidPayloadException.class, () -> this.handler.execute(task));

        assertTrue(refusal.getMessage().startsWith("Cannot link " + AMENDMENT + ARMS + " to " + STUDY + ARMS),
            refusal.getMessage());
    }

    @Test
    void passesOverContentThatIsNoSchemaPart() throws Exception
    {
        for (final String version : List.of(OLD_STUDY, STUDY, AMENDMENT)) {
            this.fixture.schemas().create(version, "approval", "sch:ApprovalRequirement", Map.of("label", "Approval"));
            this.fixture.schemas().create(version + "/approval", "risks", "sch:Topic", Map.of("text", "Risks"));
        }
        this.fixture.carryOver(AMENDMENT + "/approval/risks", OLD_STUDY + "/approval/risks");

        this.linkFollowUpsTo(STUDY);

        assertEquals(List.of(OLD_STUDY + "/approval/risks"), this.fixture.sourcesOf(AMENDMENT + "/approval/risks"));
    }

    @Test
    void passesOverLinksOfOtherTypes() throws Exception
    {
        this.fixture.link(AMENDMENT + ARMS, "related", OLD_STUDY + ARMS);

        this.linkFollowUpsTo(STUDY);

        assertEquals(List.of(), this.fixture.sourcesOf(AMENDMENT + ARMS));
    }

    @Test
    void passesOverPartsInTheArchive() throws Exception
    {
        this.fixture.schemas().create("/", "Archive", "nt:unstructured", Map.of());
        this.fixture.schemas().create("/Archive", "arms", "sch:Question",
            Map.of("text", "Archived", "dataType", "long"));
        this.fixture.carryOver("/Archive/arms", OLD_STUDY + ARMS);

        this.linkFollowUpsTo(STUDY);

        assertEquals(List.of(OLD_STUDY + ARMS), this.fixture.sourcesOf("/Archive/arms"));
    }

    @Test
    void refusesToRunOnAnythingButASchemaVersion()
    {
        final RecordingTaskContext task = this.taskOn("/Schemas/study");

        assertThrows(WorkflowDefinitionException.class, () -> this.handler.execute(task));
    }

    /** Creates two versions, whose places for one part differ, and links the part to a third, which has both. */
    private void assertTheSecondDecides(final String first, final String second) throws Exception
    {
        final Resource trial = this.fixture.schemas().schema("trial");
        this.fixture.version(trial, first, "retired");
        this.fixture.waitForTheClock();
        this.fixture.version(trial, second, "retired");
        this.fixture.version(trial, "latest", "active");
        for (final String place : List.of("/latest", "/" + first, "/" + second)) {
            this.fixture.question(trial.getPath() + place, "arms", "long");
            this.fixture.question(trial.getPath() + place, "groups", "long");
        }
        final String latest = trial.getPath() + "/latest";
        this.fixture.carryOver(AMENDMENT + ARMS, trial.getPath() + "/" + first + ARMS);
        this.fixture.carryOver(AMENDMENT + ARMS, trial.getPath() + "/" + second + "/form/groups");

        this.linkFollowUpsTo(latest);

        assertEquals(List.of(latest + "/form/groups"), this.fixture.sourcesOf(AMENDMENT + ARMS).stream()
            .filter(source -> source.startsWith(latest)).toList());
    }

    private RecordingTaskContext linkFollowUpsTo(final String version) throws Exception
    {
        final RecordingTaskContext task = this.taskOn(version);
        this.handler.execute(task);
        this.context.resourceResolver().commit();
        return task;
    }

    private RecordingTaskContext taskOn(final String path)
    {
        return RecordingTaskContext.aimedAt(this.fixture.get(path))
            .resolvingThrough(this.context.resourceResolver()).build();
    }
}
