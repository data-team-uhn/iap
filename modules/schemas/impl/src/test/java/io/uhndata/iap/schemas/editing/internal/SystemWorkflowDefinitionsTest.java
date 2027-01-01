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
package io.uhndata.iap.schemas.editing.internal;

import java.io.IOException;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;

import javax.jcr.RepositoryException;

import jakarta.json.JsonObject;

import org.apache.sling.api.resource.PersistenceException;
import org.apache.sling.api.resource.Resource;
import org.apache.sling.testing.mock.sling.ResourceResolverType;
import org.apache.sling.testing.mock.sling.junit5.SlingContext;
import org.apache.sling.testing.mock.sling.junit5.SlingContextBuilder;
import org.apache.sling.testing.mock.sling.junit5.SlingContextExtension;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;

import io.uhndata.iap.schemas.editing.internal.followups.LinkFollowUpsHandler;
import io.uhndata.iap.schemas.editing.internal.followups.SetPartSourceHandler;
import io.uhndata.iap.schemas.editing.internal.handlers.CreateSchemaVersionHandler;
import io.uhndata.iap.workflows.api.WorkflowException;
import io.uhndata.iap.workflows.testing.InstalledWorkflows;
import io.uhndata.iap.workflows.testing.ShippedWorkflows;
import io.uhndata.iap.workflows.testing.WorkflowPlugins;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Checks the shipped system workflows. Each admits administrators only and uses known steps. Their guards make up the
 * schema lifecycle: in each state, each event starts the one workflow meant for it, or none, as the engine finds them.
 *
 * @version $Id$
 * @since 0.1.0
 */
@ExtendWith(SlingContextExtension.class)
class SystemWorkflowDefinitionsTest
{
    private static final String VERSION = "sch/SchemaVersion";

    private static final String SCHEMA = "sch/Schema";

    private static final String PART = "sch/SchemaPart";

    private static final String OPTION = "sch/AnswerOption";

    private static final String UPDATE = "update";

    private static final String DRAFT = "draft";

    private static final String RETIRED = "retired";

    private static final List<String> PUBLISHED = List.of("active", RETIRED);

    private static final Set<String> BOUND_TYPES =
        Set.of("sch/SchemasHomepage", SCHEMA, VERSION, PART, OPTION);

    private static final Set<String> HANDLERS = Set.of("createEntity", "callActivity", "addTag", "removeTag", "delete",
        "addLink", "removeLinkByLabel", "copyContent", "updateContent", "createContent", "moveContent",
        "renameContent", "replaceContent", "retireActiveVersions", CreateSchemaVersionHandler.HANDLER_NAME,
        "checkValid", LinkFollowUpsHandler.HANDLER_NAME, SetPartSourceHandler.HANDLER_NAME);

    private final SlingContext context = new SlingContextBuilder(ResourceResolverType.JCR_OAK)
        .plugin(WorkflowPlugins.ENGINE)
        .build();

    private ShippedWorkflows shipped;

    private InstalledWorkflows installed;

    private int targets;

    @BeforeEach
    void setUp() throws IOException, RepositoryException
    {
        this.context.create().resource("/libs/sch/SchemaVersion", "sling:resourceSuperType", "data/Entity");
        this.shipped = ShippedWorkflows.of(SystemWorkflowDefinitionsTest.class);
        this.installed = this.shipped.installIn(this.context);
    }

    @Test
    void everyDefinitionIsReachableAdministrativeAndPerformable()
    {
        assertEquals(28, this.shipped.names().size());
        for (final String name : this.shipped.names()) {
            assertTrue(BOUND_TYPES.contains(this.shipped.targetType(name)), name);
            assertEquals(List.of("iap-administrators"), this.shipped.performers(name), name);
            assertTrue(HANDLERS.containsAll(this.shipped.handlers(name)), name);
        }
    }

    @Test
    void aDraftIsPublishedEditedOrDiscarded() throws WorkflowException, PersistenceException
    {
        assertEquals("activateSchemaVersion", answering(VERSION, "activate", tagged(DRAFT)));
        assertEquals("updateDraftSchemaVersion", answering(VERSION, UPDATE, tagged(DRAFT)));
        assertEquals("discardSchemaVersion", answering(VERSION, "discard", tagged(DRAFT)));
        assertNull(answering(VERSION, "retire", tagged(DRAFT)));
        // Not while its schema is retired
        assertNull(answering(VERSION, "activate", tagged(DRAFT).inheriting(RETIRED)));
    }

    @Test
    void anActiveVersionIsRetiredOrReworded() throws WorkflowException, PersistenceException
    {
        assertEquals("retireSchemaVersion", answering(VERSION, "retire", tagged("active")));
        assertEquals("updatePublishedSchemaVersion", answering(VERSION, UPDATE, tagged("active")));
        assertNull(answering(VERSION, "activate", tagged("active")));
    }

    @Test
    void aVersionOpenedToSubmissionsHasFollowUpsLinkedToIt()
    {
        for (final String name : List.of("activateSchemaVersion", "reactivateSchemaVersion")) {
            assertTrue(this.shipped.handlers(name).contains(LinkFollowUpsHandler.HANDLER_NAME), name);
        }
    }

    @Test
    void followUpsAreLinkedByHandToAnActiveVersionOnly() throws WorkflowException, PersistenceException
    {
        assertEquals("linkSchemaVersionFollowUps", answering(VERSION, "linkFollowUps", tagged("active")));
        assertNull(answering(VERSION, "linkFollowUps", tagged(DRAFT)));
        assertNull(answering(VERSION, "linkFollowUps", tagged(RETIRED)));
    }

    @Test
    void aRetiredVersionIsReactivatedWhileItsSchemaIsOpen() throws WorkflowException, PersistenceException
    {
        assertEquals("reactivateSchemaVersion", answering(VERSION, "activate", tagged(RETIRED)));
        assertNull(answering(VERSION, "activate", tagged(RETIRED).inheriting(RETIRED)));
        // Retired only through its schema, which reopening the schema undoes
        assertNull(answering(VERSION, "activate", tagged().inheriting(RETIRED)));
        assertNull(answering(VERSION, "retire", tagged(RETIRED)));
        assertEquals("updatePublishedSchemaVersion", answering(VERSION, UPDATE, tagged(RETIRED)));
    }

    @Test
    void aSchemaIsRetiredAndReopened() throws WorkflowException, PersistenceException
    {
        assertEquals("retireSchema", answering(SCHEMA, "retire", tagged()));
        assertNull(answering(SCHEMA, "activate", tagged()));
        assertEquals("reopenSchema", answering(SCHEMA, "activate", tagged(RETIRED)));
        assertNull(answering(SCHEMA, "retire", tagged(RETIRED)));
        assertEquals("updateSchema", answering(SCHEMA, UPDATE, tagged(RETIRED)));
        assertEquals("discardSchema", answering(SCHEMA, "discard", tagged(RETIRED)));
        assertEquals("createSchemaVersion", answering(SCHEMA, "createVersion", tagged()));
        assertNull(answering(SCHEMA, "createVersion", tagged(RETIRED)));
    }

    @Test
    void aSchemaIsGivenAndLosesFollowUpsInAnyState() throws WorkflowException, PersistenceException
    {
        for (final Tagged state : List.of(tagged(), tagged(RETIRED))) {
            assertEquals("offerSchemaFollowUp", answering(SCHEMA, "offerFollowUp", state));
            assertEquals("withdrawSchemaFollowUp", answering(SCHEMA, "withdrawFollowUp", state));
        }
        assertNull(answering(VERSION, "offerFollowUp", tagged("active")));
    }

    @Test
    void whatAPartStartsFromIsSetInAnyState() throws WorkflowException, PersistenceException
    {
        for (final String state : List.of(DRAFT, "active", RETIRED)) {
            assertEquals("setSchemaPartSource", answeringPart(PART, "startFrom", state));
        }
        assertNull(answeringPart(OPTION, "startFrom", DRAFT));
    }

    @Test
    void theContentOfADraftIsEditedAndThatOfAPublishedVersionCorrected()
        throws WorkflowException, PersistenceException
    {
        assertEquals("updateDraftSchemaPart", answeringPart(PART, UPDATE, DRAFT));
        assertEquals("updateDraftAnswerOption", answeringPart(OPTION, UPDATE, DRAFT));
        for (final String state : PUBLISHED) {
            assertEquals("updatePublishedSchemaPart", answeringPart(PART, UPDATE, state));
            assertEquals("updatePublishedAnswerOption", answeringPart(OPTION, UPDATE, state));
        }
    }

    @Test
    void partsAreAddedToAndRemovedFromDraftsOnly() throws WorkflowException, PersistenceException
    {
        assertEquals("createSchemaRequirement", answering(VERSION, "create", tagged(DRAFT)));
        assertEquals("createSchemaPart", answeringPart(PART, "create", DRAFT));
        assertEquals("discardSchemaPart", answeringPart(PART, "discard", DRAFT));
        assertEquals("discardAnswerOption", answeringPart(OPTION, "discard", DRAFT));
        for (final String state : PUBLISHED) {
            assertNull(answering(VERSION, "create", tagged(state)));
            assertNull(answeringPart(PART, "create", state));
            assertNull(answeringPart(PART, "discard", state));
            assertNull(answeringPart(OPTION, "discard", state));
        }
    }

    @Test
    void aQuestionTakingItsOptionsFromElsewhereGainsNoneOfItsOwn() throws WorkflowException, PersistenceException
    {
        final Resource version = target(VERSION, tagged(DRAFT));
        final Resource listing = this.context.create().resource(version.getPath() + "/listing",
            "sling:resourceType", PART);
        final Resource elsewhere = this.context.create().resource(version.getPath() + "/elsewhere",
            Map.of("sling:resourceType", PART, "optionsFrom", "/Vocabularies/sites"));
        this.context.resourceResolver().commit();

        assertEquals("createSchemaPart", this.installed.answering(listing, "create"));
        assertNull(this.installed.answering(elsewhere, "create"));
    }

    @Test
    void partsAndOptionsAreMovedInDraftsOnly() throws WorkflowException, PersistenceException
    {
        assertEquals("moveSchemaPart", answeringPart(PART, "move", DRAFT));
        assertEquals("moveAnswerOption", answeringPart(OPTION, "move", DRAFT));
        for (final String state : PUBLISHED) {
            assertNull(answeringPart(PART, "move", state));
            assertNull(answeringPart(OPTION, "move", state));
        }
    }

    @Test
    void partsAreRenamedInDraftsOnly() throws WorkflowException, PersistenceException
    {
        assertEquals("renameSchemaPart", answeringPart(PART, "rename", DRAFT));
        for (final String state : PUBLISHED) {
            assertNull(answeringPart(PART, "rename", state));
        }
        assertNull(answeringPart(OPTION, "rename", DRAFT));
    }

    @Test
    void partsHaveWhenTheyApplySetInDraftsOnly() throws WorkflowException, PersistenceException
    {
        assertEquals("updateDraftSchemaCondition", answeringPart(PART, "condition", DRAFT));
        for (final String state : PUBLISHED) {
            assertNull(answeringPart(PART, "condition", state));
        }
        assertNull(answeringPart(OPTION, "condition", DRAFT));
    }

    @Test
    void partsAreCreatedWithTheNamesTheyCanBeRenamedTo()
    {
        final List<String> patterns = new ArrayList<>();
        final List<String> hints = new ArrayList<>();
        for (final String name : this.shipped.names()) {
            this.shipped.activities(name).stream()
                .filter(activity -> Set.of("createContent", "renameContent").contains(activity.getString("handler")))
                .forEach(activity -> {
                    patterns.add(activity.getString("namePattern", ""));
                    if ("createContent".equals(activity.getString("handler"))) {
                        hints.add(activity.getString("nameHint", ""));
                    }
                });
        }
        assertEquals(3, patterns.size());
        assertEquals(Set.of("^[A-Za-z0-9][A-Za-z0-9_-]*$"), Set.copyOf(patterns));
        // The create workflows say the same rule in words
        assertEquals(2, hints.size());
        assertEquals(Set.of("Letters, digits, - and _, starting with a letter or a digit."), Set.copyOf(hints));
    }

    @Test
    void anOptionTakesNoNameOfItsOwn()
    {
        final JsonObject types = this.shipped.firstVersion("createSchemaPart").getJsonObject("create")
            .getJsonObject("types");
        assertFalse(types.getJsonObject("option").getBoolean("named"));
        assertFalse(types.getJsonObject("question").containsKey("named"));
    }

    @Test
    void anOptionMovesOnlyAmongTheOptionsOfItsQuestion()
    {
        // In another question, it could repeat a value, or join a question that takes its options from elsewhere
        assertEquals("sch/Question",
            this.shipped.firstVersion("moveAnswerOption").getJsonObject("move").getString("within"));
        assertEquals("sch/SchemaVersion",
            this.shipped.firstVersion("moveSchemaPart").getJsonObject("move").getString("within"));
    }

    @Test
    void theUpdatesOfAVersionSayWhatTheyAllow()
    {
        int updates = 0;
        for (final String name : this.shipped.names()) {
            final JsonObject version = this.shipped.firstVersion(name);
            if (VERSION.equals(this.shipped.targetType(name))
                && UPDATE.equals(version.getJsonObject("requested").getString("messageName"))) {
                assertFalse(version.getString("notice", "").isBlank(), name);
                updates++;
            }
        }
        assertEquals(2, updates);
    }

    @Test
    void aSchemaIsCreatedOnTheHomepage() throws WorkflowException, PersistenceException
    {
        assertEquals("createSchema", answering("sch/SchemasHomepage", "create", tagged()));
    }

    private static Tagged tagged(final String... tags)
    {
        return new Tagged(tags, new String[0]);
    }

    /**
     * The shipped workflow the engine finds for an event aimed at new content in a given state.
     *
     * @param type the content's resource type
     * @param event the event
     * @param state the tags the content carries itself and inherits
     * @return the definition's name; {@code null} if none takes the event
     * @throws WorkflowException if several definitions take the event
     * @throws PersistenceException if the content cannot be committed
     */
    private String answering(final String type, final String event, final Tagged state)
        throws WorkflowException, PersistenceException
    {
        return this.installed.answering(target(type, state), event);
    }

    /**
     * The shipped workflow the engine finds for an event aimed at something inside a version in a given state.
     *
     * @param type the resource type of what is inside the version
     * @param event the event
     * @param versionTag the lifecycle tag on the version
     * @return the definition's name; {@code null} if none takes the event
     * @throws WorkflowException if several definitions take the event
     * @throws PersistenceException if the content cannot be committed
     */
    private String answeringPart(final String type, final String event, final String versionTag)
        throws WorkflowException, PersistenceException
    {
        final Resource version = target(VERSION, tagged(versionTag));
        final Resource part = this.context.create().resource(version.getPath() + "/section/question",
            "sling:resourceType", type);
        this.context.resourceResolver().commit();
        return this.installed.answering(part, event);
    }

    /** New content of a type in a state, committed so that the engine's own session sees it. */
    private Resource target(final String type, final Tagged state) throws PersistenceException
    {
        final Resource target = this.context.create().resource("/content/target" + this.targets++,
            Map.of("sling:resourceType", type, "tags", state.tags(), "inheritedTags", state.inheritedTags()));
        this.context.resourceResolver().commit();
        return target;
    }

    /**
     * The tags content carries itself, and those it inherits from its ancestors.
     *
     * @param tags placed on the content itself
     * @param inheritedTags inherited from its ancestors
     */
    private record Tagged(String[] tags, String[] inheritedTags)
    {
        Tagged inheriting(final String... inherited)
        {
            return new Tagged(this.tags, inherited);
        }
    }
}
