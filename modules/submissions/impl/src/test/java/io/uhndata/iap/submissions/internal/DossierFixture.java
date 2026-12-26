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
package io.uhndata.iap.submissions.internal;

import java.util.Map;

import javax.jcr.Node;
import javax.jcr.RepositoryException;

import org.apache.sling.api.resource.PersistenceException;
import org.apache.sling.api.resource.Resource;
import org.apache.sling.testing.mock.sling.junit5.SlingContext;

import io.uhndata.iap.content.models.Content;
import io.uhndata.iap.entities.models.Entity;
import io.uhndata.iap.schemas.models.DossierCreation;
import io.uhndata.iap.schemas.models.DossierType;
import io.uhndata.iap.schemas.models.Schema;
import io.uhndata.iap.schemas.models.SchemaVersion;
import io.uhndata.iap.submissions.models.Dossier;
import io.uhndata.iap.submissions.models.Submission;
import io.uhndata.iap.tags.testing.PropertyTagging;
import io.uhndata.iap.utils.ReferenceUtils;
import io.uhndata.iap.workflows.models.Activity;

/**
 * A study schema with an active version, and the homepages its submissions and dossiers go under. It serves the tests
 * of the steps that raise, file and carry over submissions. The context must be JCR-backed: versions, schemas and
 * dossier types are named by REFERENCEs.
 *
 * @version $Id$
 * @since 0.1.0
 */
public final class DossierFixture
{
    public static final String TYPE = "sling:resourceType";

    public static final String SUBMISSIONS = "/Submissions";

    public static final String STUDY_VERSION = "/Schemas/study/v1";

    public static final String ACTOR = "demo-requester";

    public static final String OPENED_ROLE = "opened";

    private final SlingContext context;

    private DossierFixture(final SlingContext context)
    {
        this.context = context;
    }

    /**
     * Registers the models and the tags, and creates the homepages and the study schema with its active version.
     *
     * @param context the test's context
     * @return the fixture, for naming dossier types and reading back
     * @throws PersistenceException when the content cannot be saved
     * @throws RepositoryException when a node cannot be made referenceable
     */
    public static DossierFixture installIn(final SlingContext context) throws PersistenceException, RepositoryException
    {
        context.addModelsForClasses(Content.class, Entity.class, Schema.class, SchemaVersion.class,
            DossierType.class, Submission.class, Dossier.class, Activity.class);
        PropertyTagging.installIn(context);
        context.create().resource(SUBMISSIONS);
        context.create().resource("/Dossiers");
        final DossierFixture fixture = new DossierFixture(context);
        fixture.schemaVersion(STUDY_VERSION);
        return fixture;
    }

    /**
     * Creates an active version, in a schema that is created with its first one.
     *
     * @param path the path of the version
     * @return the version
     * @throws PersistenceException when it cannot be saved
     * @throws RepositoryException when it cannot be made referenceable
     */
    public Resource schemaVersion(final String path) throws PersistenceException, RepositoryException
    {
        final String schema = path.substring(0, path.lastIndexOf('/'));
        if (this.resource(schema) == null) {
            this.referenceable(schema, Map.of(TYPE, Schema.RESOURCE_TYPE, "title", "A schema"));
        }
        return this.referenceable(path, Map.of(TYPE, SchemaVersion.RESOURCE_TYPE, "version", "1.0",
            "tags", new String[] { "active" }));
    }

    /**
     * Has a schema version name a dossier type labeled "Study", created the first time it is asked for.
     *
     * @param version the path of the schema version
     * @param creation when that type opens a dossier
     * @throws PersistenceException when the content cannot be saved
     * @throws RepositoryException when the type cannot be made referenceable
     */
    public void giveADossierType(final String version, final DossierCreation creation)
        throws PersistenceException, RepositoryException
    {
        final String path = "/DossierTypes/" + storedName(creation);
        final Resource existing = this.resource(path);
        final Resource type = existing != null ? existing
            : this.referenceable(path, Map.of(TYPE, DossierType.RESOURCE_TYPE, "label", "Study",
                "creation", storedName(creation)));
        ReferenceUtils.setReference(this.resource(version), "dossierType", type);
        this.context.resourceResolver().commit();
    }

    /**
     * Creates a node and makes it referenceable, as the schema module's node types are.
     *
     * @param path where to create it
     * @param properties its properties
     * @return the saved resource
     * @throws PersistenceException when it cannot be saved
     * @throws RepositoryException when the mixin cannot be added
     */
    public Resource referenceable(final String path, final Map<String, Object> properties)
        throws PersistenceException, RepositoryException
    {
        final Resource resource = this.context.create().resource(path, properties);
        resource.adaptTo(Node.class).addMixin("mix:referenceable");
        this.context.resourceResolver().commit();
        return resource;
    }

    /**
     * Reads a resource through the test's session.
     *
     * @param path its path
     * @return the resource, or {@code null} if there is none
     */
    public Resource resource(final String path)
    {
        return this.context.resourceResolver().getResource(path);
    }

    private static String storedName(final DossierCreation creation)
    {
        return switch (creation) {
            case ALWAYS -> "always";
            case WHEN_NEEDED -> "whenNeeded";
        };
    }
}
