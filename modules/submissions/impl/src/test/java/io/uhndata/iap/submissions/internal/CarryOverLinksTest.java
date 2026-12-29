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

import java.util.List;
import java.util.Map;

import javax.jcr.RepositoryException;

import org.apache.sling.api.resource.PersistenceException;
import org.apache.sling.testing.mock.sling.ResourceResolverType;
import org.apache.sling.testing.mock.sling.junit5.SlingContext;
import org.apache.sling.testing.mock.sling.junit5.SlingContextExtension;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;

import io.uhndata.iap.content.models.Content;
import io.uhndata.iap.links.models.Linkable;
import io.uhndata.iap.links.testing.LinkServices;
import io.uhndata.iap.schemas.models.SchemaPart;
import io.uhndata.iap.schemas.models.SchemaVersion;

import static org.junit.jupiter.api.Assertions.assertEquals;

/**
 * Unit tests for {@link CarryOverLinks}: which links lead from a follow-up's schema version to the original's.
 *
 * @version $Id$
 * @since 0.1.0
 */
@ExtendWith(SlingContextExtension.class)
class CarryOverLinksTest
{
    private static final String STUDY = DossierFixture.STUDY_VERSION;

    private static final String NEWER_STUDY = "/Schemas/study/v2";

    private static final String AMENDMENT = "/Schemas/amendment/v1";

    private static final String TITLE = "/title";

    private final SlingContext context = new SlingContext(ResourceResolverType.JCR_OAK);

    private DossierFixture fixture;

    @BeforeEach
    void setUp() throws PersistenceException, RepositoryException
    {
        this.fixture = DossierFixture.installIn(this.context);
        LinkServices.installIn(this.context).defineInternal("carriesOver");
        this.fixture.schemaVersion(NEWER_STUDY);
        this.fixture.schemaVersion(AMENDMENT);
        for (final String version : List.of(STUDY, NEWER_STUDY, AMENDMENT)) {
            this.part(version + TITLE);
        }
    }

    @Test
    void findsNoneWhereNothingIsLinked()
    {
        assertEquals(List.of(), this.linksInto(STUDY));
    }

    @Test
    void findsALinkedPartAtAnyDepth() throws Exception
    {
        this.part(AMENDMENT + "/details");
        this.part(AMENDMENT + "/details/reason");
        this.link(AMENDMENT + "/details/reason", STUDY + TITLE);

        assertEquals(List.of("/details/reason <- " + STUDY + TITLE), this.linksInto(STUDY));
    }

    @Test
    void followsTheLinkIntoTheOriginalsOwnVersion() throws Exception
    {
        this.link(AMENDMENT + TITLE, STUDY + TITLE);
        this.link(AMENDMENT + TITLE, NEWER_STUDY + TITLE);

        assertEquals(List.of(TITLE + " <- " + STUDY + TITLE), this.linksInto(STUDY));
        assertEquals(List.of(TITLE + " <- " + NEWER_STUDY + TITLE), this.linksInto(NEWER_STUDY));
    }

    @Test
    void passesOverALinkIntoAnotherVersionOnly() throws Exception
    {
        this.link(AMENDMENT + TITLE, NEWER_STUDY + TITLE);

        assertEquals(List.of(), this.linksInto(STUDY));
    }

    @Test
    void followsOneLinkOfAPartWithSeveralIntoTheOriginalsVersion() throws Exception
    {
        this.part(STUDY + "/subtitle");
        this.link(AMENDMENT + TITLE, STUDY + TITLE);
        this.link(AMENDMENT + TITLE, STUDY + "/subtitle");

        assertEquals(1, this.linksInto(STUDY).size());
    }

    @Test
    void passesOverALinkWhoseTargetWasDeleted() throws Exception
    {
        this.link(AMENDMENT + TITLE, STUDY + TITLE);
        // Not committed: these test links are hard references, where the shipped type is weak
        this.context.resourceResolver().delete(this.fixture.resource(STUDY + TITLE));

        assertEquals(List.of(), this.linksInto(STUDY));
    }

    /** The links from the amendment into a version, each as the linked part's relative path and its source. */
    private List<String> linksInto(final String version)
    {
        return new CarryOverLinks(this.version(version)).from(this.version(AMENDMENT)).stream()
            .map(link -> link.part().getPath().substring(AMENDMENT.length()) + " <- " + link.source().getPath())
            .toList();
    }

    private SchemaVersion version(final String path)
    {
        return this.fixture.resource(path).adaptTo(SchemaVersion.class);
    }

    private void part(final String path) throws PersistenceException, RepositoryException
    {
        this.fixture.referenceable(path, Map.of(DossierFixture.TYPE, "sch/Question",
            "sling:resourceSuperType", SchemaPart.RESOURCE_TYPE));
    }

    private void link(final String part, final String source) throws PersistenceException
    {
        this.fixture.resource(part).adaptTo(Linkable.class)
            .addLink(this.fixture.resource(source).adaptTo(Content.class), "carriesOver", null);
        this.context.resourceResolver().commit();
    }
}
