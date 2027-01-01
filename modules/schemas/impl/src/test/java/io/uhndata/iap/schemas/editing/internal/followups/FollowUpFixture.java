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

import javax.jcr.RepositoryException;
import javax.jcr.Session;

import org.apache.sling.api.resource.ModifiableValueMap;
import org.apache.sling.api.resource.PersistenceException;
import org.apache.sling.api.resource.Resource;
import org.apache.sling.testing.mock.sling.junit5.SlingContext;

import io.uhndata.iap.content.models.Content;
import io.uhndata.iap.links.models.InternalLink;
import io.uhndata.iap.links.models.Linkable;
import io.uhndata.iap.links.testing.LinkServices;
import io.uhndata.iap.schemas.editing.internal.SchemaFixture;
import io.uhndata.iap.schemas.models.SchemaPart;
import io.uhndata.iap.tags.testing.PropertyTagging;

/**
 * A study schema with a retired version and the active one that replaced it, and an amendment schema with an active
 * version. Each version has an empty form called {@code form}. Nothing is linked: a test adds the links it needs,
 * the one offering amendments of a study included. The context must be backed by Oak.
 *
 * @version $Id$
 * @since 0.1.0
 */
final class FollowUpFixture
{
    static final String STUDY_SCHEMA = "/Schemas/study";

    static final String OLD_STUDY = STUDY_SCHEMA + "/v1";

    static final String STUDY = STUDY_SCHEMA + "/v2";

    static final String AMENDMENT_SCHEMA = "/Schemas/amendment";

    static final String AMENDMENT = AMENDMENT_SCHEMA + "/v1";

    private static final String CARRIES_OVER = "carriesOver";

    private static final String FOLLOW_UP = "followUp";

    private final SlingContext context;

    private final SchemaFixture schemas;

    private final LinkServices links;

    FollowUpFixture(final SlingContext context) throws PersistenceException, RepositoryException
    {
        this.context = context;
        this.schemas = new SchemaFixture(context);
        PropertyTagging.installIn(context);
        for (final String base : List.of("FormItem", "Requirement")) {
            context.create().resource("/libs/sch/" + base, "sling:resourceSuperType", SchemaPart.RESOURCE_TYPE);
        }
        context.create().resource("/libs/sch/Question", "sling:resourceSuperType", "sch/FormItem", "carriesOver", true);
        this.links = LinkServices.installIn(context);
        this.links.defineInternal(CARRIES_OVER);
        this.links.defineInternal(FOLLOW_UP);
        this.links.defineInternal("related");
        final Resource study = this.schemas.schema("study");
        this.version(study, "v1", "retired");
        this.version(study, "v2", "active");
        this.version(this.schemas.schema("amendment"), "v1", "active");
    }

    /**
     * Adds a version with an empty form to a schema.
     *
     * @param schema the schema
     * @param name the version's node name
     * @param tags its tags
     * @throws PersistenceException when it cannot be created
     */
    void version(final Resource schema, final String name, final String... tags) throws PersistenceException
    {
        final Resource version = this.schemas.version(schema, name, tags);
        this.schemas.create(version.getPath(), "form", "sch:FormRequirement", Map.of("label", "The form"));
    }

    /**
     * Adds a question to a version's form.
     *
     * @param version the version's path
     * @param name the question's node name
     * @param dataType what it takes for an answer
     * @throws PersistenceException when it cannot be created
     */
    void question(final String version, final String name, final String dataType) throws PersistenceException
    {
        this.schemas.create(version + "/form", name, "sch:Question",
            Map.of("text", "The " + name, "dataType", dataType));
    }

    /**
     * Has a question of one version start from a question of another.
     *
     * @param part the path of the question that starts from the other
     * @param source the path of the other question
     * @throws PersistenceException when the link cannot be saved
     */
    void carryOver(final String part, final String source) throws PersistenceException
    {
        this.link(part, CARRIES_OVER, source);
    }

    /**
     * Has a schema offer a kind of follow-up.
     *
     * @param original the path of the schema whose submissions can be followed up
     * @param kind what the kind is called
     * @param followUp the path of the schema the follow-ups are filed on
     * @throws PersistenceException when the link cannot be saved
     */
    void offer(final String original, final String kind, final String followUp) throws PersistenceException
    {
        this.link(original, FOLLOW_UP, followUp, kind);
    }

    /**
     * Links any content to other content.
     *
     * @param from the path of the content holding the link
     * @param type the link's type
     * @param to the path of the linked content
     * @throws PersistenceException when the link cannot be saved
     */
    void link(final String from, final String type, final String to) throws PersistenceException
    {
        this.link(from, type, to, null);
    }

    private void link(final String from, final String type, final String to, final String label)
        throws PersistenceException
    {
        this.get(from).adaptTo(Linkable.class).addLink(this.get(to).adaptTo(Content.class), type, label);
        this.context.resourceResolver().commit();
    }

    /**
     * Narrows what {@code carriesOver} links may point at.
     *
     * @param nodeType the only node type accepted
     * @throws Exception when the link type cannot be changed
     */
    void acceptSourcesOnlyOf(final String nodeType) throws Exception
    {
        this.get("/LinkTypes/" + CARRIES_OVER).adaptTo(ModifiableValueMap.class)
            .put("requiredDestinationTypes", new String[] { nodeType });
        // Defining another type has the links service read them all again
        this.links.defineInternal("another");
    }

    /** Waits until what is created next has a later creation date than what was created last. */
    void waitForTheClock()
    {
        final long now = System.currentTimeMillis();
        while (System.currentTimeMillis() == now) {
            Thread.onSpinWait();
        }
    }

    /**
     * Moves content, as archiving does. Its links stay, and so do those to it.
     *
     * @param from its path
     * @param to its new path
     * @throws RepositoryException when it cannot be moved
     */
    void move(final String from, final String to) throws RepositoryException
    {
        final Session session = this.context.resourceResolver().adaptTo(Session.class);
        session.move(from, to);
        session.save();
    }

    /**
     * The paths a question starts from.
     *
     * @param part the question's path
     * @return the paths, sorted
     */
    List<String> sourcesOf(final String part)
    {
        return this.get(part).adaptTo(Linkable.class).getLinks(CARRIES_OVER).stream()
            .map(link -> ((InternalLink) link).getDestination().getPath())
            .sorted()
            .toList();
    }

    /**
     * Reads a resource through the test's session.
     *
     * @param path its path
     * @return the resource, or {@code null} if there is none
     */
    Resource get(final String path)
    {
        return this.schemas.get(path);
    }

    /**
     * The fixture of schemas underneath.
     *
     * @return the fixture
     */
    SchemaFixture schemas()
    {
        return this.schemas;
    }
}
