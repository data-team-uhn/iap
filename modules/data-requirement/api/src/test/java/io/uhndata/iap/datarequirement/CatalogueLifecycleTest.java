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
package io.uhndata.iap.datarequirement;

import java.io.IOException;
import java.util.Map;

import javax.jcr.RepositoryException;

import org.apache.sling.api.resource.PersistenceException;
import org.apache.sling.api.resource.Resource;
import org.apache.sling.testing.mock.sling.ResourceResolverType;
import org.apache.sling.testing.mock.sling.junit5.SlingContext;
import org.apache.sling.testing.mock.sling.junit5.SlingContextBuilder;
import org.apache.sling.testing.mock.sling.junit5.SlingContextExtension;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;

import io.uhndata.iap.workflows.api.WorkflowException;
import io.uhndata.iap.workflows.testing.InstalledWorkflows;
import io.uhndata.iap.workflows.testing.ShippedWorkflows;
import io.uhndata.iap.workflows.testing.WorkflowPlugins;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

/**
 * Checks the catalogue lifecycle the shipped workflows make up, by asking the engine which one takes each event. In
 * each state, an event starts the one workflow meant for it, or none.
 *
 * @version $Id$
 * @since 0.1.0
 */
@ExtendWith(SlingContextExtension.class)
class CatalogueLifecycleTest
{
    private static final String ACTIVATE = "activate";

    private static final String RETIRE = "retire";

    private static final String DRAFT = "draft";

    private static final String ACTIVE = "active";

    private static final String RETIRED = "retired";

    private final SlingContext context = new SlingContextBuilder(ResourceResolverType.JCR_OAK)
        .plugin(WorkflowPlugins.ENGINE)
        .build();

    private InstalledWorkflows installed;

    private int targets;

    @BeforeEach
    void setUp() throws IOException, RepositoryException
    {
        this.installed = ShippedWorkflows.of(CatalogueLifecycleTest.class).installIn(this.context);
    }

    @Test
    void aDraftIsPublishedWhileItsCatalogueIsOpen() throws WorkflowException, PersistenceException
    {
        final Resource draft = version(DRAFT);

        assertEquals("activateCatalogueVersion", this.installed.answering(draft, ACTIVATE));
        assertNull(this.installed.answering(draft, RETIRE));
        assertNull(this.installed.answering(versionOfARetiredCatalogue(DRAFT), ACTIVATE));
    }

    @Test
    void anActiveVersionIsRetired() throws WorkflowException, PersistenceException
    {
        final Resource active = version(ACTIVE);

        assertEquals("retireCatalogueVersion", this.installed.answering(active, RETIRE));
        assertNull(this.installed.answering(active, ACTIVATE));
    }

    @Test
    void aRetiredVersionIsReactivatedWhileItsCatalogueIsOpen() throws WorkflowException, PersistenceException
    {
        final Resource retired = version(RETIRED);

        assertEquals("reactivateCatalogueVersion", this.installed.answering(retired, ACTIVATE));
        assertNull(this.installed.answering(retired, RETIRE));
        assertNull(this.installed.answering(versionOfARetiredCatalogue(RETIRED), ACTIVATE));
        // Retired only through its catalogue, which reopening the catalogue undoes
        assertNull(this.installed.answering(versionOfARetiredCatalogue(), ACTIVATE));
    }

    @Test
    void anOpenCatalogueIsRetired() throws WorkflowException, PersistenceException
    {
        final Resource open = catalogue();

        assertEquals("retireCatalogue", this.installed.answering(open, RETIRE));
        assertNull(this.installed.answering(open, ACTIVATE));
    }

    @Test
    void aRetiredCatalogueIsReopened() throws WorkflowException, PersistenceException
    {
        final Resource retired = catalogue(RETIRED);

        assertEquals("reopenCatalogue", this.installed.answering(retired, ACTIVATE));
        assertNull(this.installed.answering(retired, RETIRE));
    }

    private Resource catalogue(final String... tags) throws PersistenceException
    {
        return target("datareq/Catalogue", tags, new String[0]);
    }

    private Resource version(final String... tags) throws PersistenceException
    {
        return target("datareq/CatalogueVersion", tags, new String[0]);
    }

    private Resource versionOfARetiredCatalogue(final String... tags) throws PersistenceException
    {
        return target("datareq/CatalogueVersion", tags, new String[] { RETIRED });
    }

    /**
     * A resource with the tags it carries itself and those it inherits, committed so that the engine's own session
     * sees it.
     */
    private Resource target(final String type, final String[] tags, final String[] inheritedTags)
        throws PersistenceException
    {
        final Resource target = this.context.create().resource("/Catalogues/target" + this.targets++,
            Map.of("sling:resourceType", type, "tags", tags, "inheritedTags", inheritedTags));
        this.context.resourceResolver().commit();
        return target;
    }
}
