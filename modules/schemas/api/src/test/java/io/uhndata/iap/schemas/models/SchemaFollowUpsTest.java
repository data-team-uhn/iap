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
package io.uhndata.iap.schemas.models;

import java.util.List;

import javax.jcr.Node;

import org.apache.sling.api.resource.Resource;
import org.apache.sling.testing.mock.sling.ResourceResolverType;
import org.apache.sling.testing.mock.sling.junit5.SlingContext;
import org.apache.sling.testing.mock.sling.junit5.SlingContextExtension;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;

import io.uhndata.iap.content.models.Content;
import io.uhndata.iap.links.models.Linkable;
import io.uhndata.iap.links.testing.LinkServices;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Unit tests for {@link Schema#getFollowUps()}. JCR-backed, since links are references.
 *
 * @version $Id$
 * @since 0.1.0
 */
@ExtendWith(SlingContextExtension.class)
class SchemaFollowUpsTest
{
    private static final String STUDY = "/Schemas/study";

    private static final String AMENDMENT = "/Schemas/amendment";

    private final SlingContext context = new SlingContext(ResourceResolverType.JCR_OAK);

    @BeforeEach
    void setUp() throws Exception
    {
        LinkServices.installIn(this.context).defineInternal("followUp");
        this.create(STUDY, Schema.RESOURCE_TYPE);
        this.create(AMENDMENT, Schema.RESOURCE_TYPE);
    }

    @Test
    void offersNoneUntilItIsLinked()
    {
        assertEquals(List.of(), this.offers());
    }

    @Test
    void offersEachKindOnTheSchemaItIsLinkedTo() throws Exception
    {
        this.create("/Schemas/closure", Schema.RESOURCE_TYPE);
        this.link("Amendment", AMENDMENT);
        this.link("Renewal", AMENDMENT);
        this.link("Closure", "/Schemas/closure");

        assertEquals(List.of("Amendment on " + AMENDMENT, "Closure on /Schemas/closure", "Renewal on " + AMENDMENT),
            this.offers());
    }

    @Test
    void passesOverALinkThatNamesNoKind() throws Exception
    {
        this.link(null, AMENDMENT);

        assertEquals(List.of(), this.offers());
    }

    @Test
    void passesOverALinkToSomethingOtherThanASchema() throws Exception
    {
        this.create(AMENDMENT + "/v1", SchemaVersion.RESOURCE_TYPE);
        this.link("Amendment", AMENDMENT + "/v1");

        assertEquals(List.of(), this.offers());
    }

    @Test
    void passesOverALinkWhoseTargetWasDeleted() throws Exception
    {
        this.link("Amendment", AMENDMENT);
        // Not committed: the repository would refuse to leave a reference to nothing
        this.context.resourceResolver().delete(this.get(AMENDMENT));

        assertEquals(List.of(), this.offers());
    }

    @Test
    void saysWhetherItOffersFollowUpsOnAnotherSchema() throws Exception
    {
        this.create("/Schemas/closure", Schema.RESOURCE_TYPE);
        this.link("Amendment", AMENDMENT);
        final Schema study = this.get(STUDY).adaptTo(Schema.class);

        assertTrue(study.offersFollowUpsOn(this.get(AMENDMENT).adaptTo(Schema.class)));
        assertFalse(study.offersFollowUpsOn(this.get("/Schemas/closure").adaptTo(Schema.class)));
    }

    /** What the study offers, sorted: links are kept in no particular order. */
    private List<String> offers()
    {
        return this.get(STUDY).adaptTo(Schema.class).getFollowUps().stream()
            .map(offer -> offer.kind() + " on " + offer.schema().getPath())
            .sorted()
            .toList();
    }

    private void link(final String kind, final String target) throws Exception
    {
        this.get(STUDY).adaptTo(Linkable.class).addLink(this.get(target).adaptTo(Content.class), "followUp", kind);
        this.context.resourceResolver().commit();
    }

    private void create(final String path, final String type) throws Exception
    {
        final Resource resource = this.context.create().resource(path, "sling:resourceType", type);
        resource.adaptTo(Node.class).addMixin("mix:referenceable");
        this.context.resourceResolver().commit();
    }

    private Resource get(final String path)
    {
        return this.context.resourceResolver().getResource(path);
    }
}
