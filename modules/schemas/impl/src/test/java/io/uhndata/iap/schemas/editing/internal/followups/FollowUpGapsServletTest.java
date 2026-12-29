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

import java.io.IOException;
import java.io.StringReader;
import java.util.List;
import java.util.Map;

import jakarta.json.Json;
import jakarta.json.JsonArray;
import jakarta.json.JsonObject;

import org.apache.sling.testing.mock.sling.ResourceResolverType;
import org.apache.sling.testing.mock.sling.junit5.SlingContext;
import org.apache.sling.testing.mock.sling.junit5.SlingContextExtension;
import org.apache.sling.testing.mock.sling.servlet.MockSlingJakartaHttpServletRequest;
import org.apache.sling.testing.mock.sling.servlet.MockSlingJakartaHttpServletResponse;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;

import io.uhndata.iap.content.models.Content;
import io.uhndata.iap.links.models.Linkable;
import io.uhndata.iap.tags.models.Taggable;

import static io.uhndata.iap.schemas.editing.internal.followups.FollowUpFixture.AMENDMENT;
import static io.uhndata.iap.schemas.editing.internal.followups.FollowUpFixture.OLD_STUDY;
import static io.uhndata.iap.schemas.editing.internal.followups.FollowUpFixture.STUDY;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;

/**
 * Unit tests for {@link FollowUpGapsServlet} and the {@link FollowUpGap}s it serves.
 *
 * @version $Id$
 * @since 0.1.0
 */
@ExtendWith(SlingContextExtension.class)
class FollowUpGapsServletTest
{
    private static final String ARMS = "/form/arms";

    private static final String DROPPED = "/form/dropped";

    private final SlingContext context = new SlingContext(ResourceResolverType.JCR_OAK);

    private final FollowUpGapsServlet servlet = new FollowUpGapsServlet();

    private FollowUpFixture fixture;

    @BeforeEach
    void setUp() throws Exception
    {
        this.fixture = new FollowUpFixture(this.context);
        this.fixture.question(OLD_STUDY, "arms", "long");
        this.fixture.question(OLD_STUDY, "dropped", "long");
        this.fixture.question(STUDY, "arms", "long");
        this.fixture.question(AMENDMENT, "arms", "long");
        this.fixture.question(AMENDMENT, "dropped", "long");
        this.fixture.link(STUDY, "followUp", "/Schemas/amendment");
    }

    @Test
    void namesThePartsAFollowUpLeavesEmptyAndWhetherTheyCanBeLinked() throws Exception
    {
        this.fixture.carryOver(AMENDMENT + ARMS, OLD_STUDY + ARMS);
        this.fixture.carryOver(AMENDMENT + DROPPED, OLD_STUDY + DROPPED);

        final JsonArray gaps = this.gapsOf(STUDY);

        assertEquals(1, gaps.size());
        final JsonObject gap = gaps.getJsonObject(0);
        assertEquals(this.json("{'path':'/Schemas/amendment/v1','title':'The amendment schema','version':'v1'}"),
            gap.getJsonObject("followUp"));
        assertEquals(this.json("{'path':'/Schemas/study/v2','title':'The study schema','version':'v2'}"),
            gap.getJsonObject("original"));
        assertEquals(List.of(
            this.json("{'path':'" + AMENDMENT + ARMS + "','name':'\\'The arms\\'','linkable':true}"),
            this.json("{'path':'" + AMENDMENT + DROPPED + "','name':'\\'The dropped\\'','linkable':false}")),
            gap.getJsonArray("parts"));
    }

    @Test
    void servesTheSameGapOnTheFollowUpsVersion() throws Exception
    {
        this.fixture.carryOver(AMENDMENT + ARMS, OLD_STUDY + ARMS);
        this.fixture.carryOver(AMENDMENT + DROPPED, OLD_STUDY + DROPPED);

        assertEquals(this.gapsOf(STUDY), this.gapsOf(AMENDMENT));
    }

    @Test
    void servesNoneOnceEveryPartStartsFromTheVersion() throws Exception
    {
        this.fixture.carryOver(AMENDMENT + ARMS, OLD_STUDY + ARMS);
        assertEquals(1, this.gapsOf(STUDY).size());

        this.fixture.carryOver(AMENDMENT + ARMS, STUDY + ARMS);

        assertEquals(0, this.gapsOf(STUDY).size());
        assertEquals(0, this.gapsOf(AMENDMENT).size());
    }

    @Test
    void servesNoneForARetiredOriginal() throws Exception
    {
        this.fixture.link(OLD_STUDY, "followUp", "/Schemas/amendment");
        this.fixture.carryOver(AMENDMENT + ARMS, STUDY + ARMS);

        assertEquals(0, this.gapsOf(OLD_STUDY).size());
    }

    @Test
    void servesNoneForARetiredFollowUp() throws Exception
    {
        final String retired = "/Schemas/amendment/v0";
        this.fixture.version(this.fixture.get("/Schemas/amendment"), "v0", "retired");
        this.fixture.question(retired, "arms", "long");
        this.fixture.carryOver(retired + ARMS, OLD_STUDY + ARMS);

        assertEquals(0, this.gapsOf(retired).size());
    }

    @Test
    void servesNoneForAFollowUpWhoseSchemaIsRetired() throws Exception
    {
        this.fixture.carryOver(AMENDMENT + ARMS, OLD_STUDY + ARMS);
        this.fixture.get("/Schemas/amendment").adaptTo(Taggable.class).tag("retired");
        this.context.resourceResolver().commit();

        assertEquals(0, this.gapsOf(STUDY).size());
        assertEquals(0, this.gapsOf(AMENDMENT).size());
    }

    @Test
    void servesOneGapForSeveralKindsOfFollowUpOnOneSchema() throws Exception
    {
        this.fixture.carryOver(AMENDMENT + ARMS, OLD_STUDY + ARMS);
        this.fixture.get(STUDY).adaptTo(Linkable.class).addLink(
            this.fixture.get("/Schemas/amendment").adaptTo(Content.class), "followUp", "Renewal");
        this.context.resourceResolver().commit();

        assertEquals(1, this.gapsOf(STUDY).size());
    }

    @Test
    void servesNoneForAnOriginalThatDoesNotOfferTheFollowUp() throws Exception
    {
        // As a copy of the amendment's schema is, until a study offers it
        final String copy = "/Schemas/closure/v1";
        this.fixture.version(this.fixture.schemas().schema("closure"), "v1", "draft");
        this.fixture.question(copy, "arms", "long");
        this.fixture.carryOver(copy + ARMS, OLD_STUDY + ARMS);
        assertEquals(0, this.gapsOf(copy).size());

        this.fixture.link(STUDY, "followUp", "/Schemas/closure");

        assertEquals(1, this.gapsOf(copy).size());
    }

    @Test
    void passesOverSourcesInTheArchive() throws Exception
    {
        this.fixture.schemas().create("/", "Archive", "nt:unstructured", Map.of());
        this.fixture.question(STUDY, "groups", "long");
        this.fixture.carryOver(AMENDMENT + ARMS, OLD_STUDY + ARMS);
        this.fixture.carryOver(AMENDMENT + DROPPED, STUDY + "/form/groups");
        this.fixture.move(OLD_STUDY, "/Archive/v1");
        this.fixture.move(STUDY + "/form/groups", "/Archive/groups");

        assertEquals(0, this.gapsOf(AMENDMENT).size());
        assertEquals(0, this.gapsOf(STUDY).size());
    }

    @Test
    void servesAPartLinkedToOneThatTakesAnotherAnswer() throws Exception
    {
        this.fixture.question(STUDY, "start", "date");
        this.fixture.carryOver(AMENDMENT + ARMS, OLD_STUDY + ARMS);
        this.fixture.carryOver(AMENDMENT + ARMS, STUDY + "/form/start");

        final JsonObject part = this.gapsOf(STUDY).getJsonObject(0).getJsonArray("parts").getJsonObject(0);

        assertEquals(AMENDMENT + ARMS, part.getString("path"));
        // It has a link into the version already, so linking again adds none
        assertFalse(part.getBoolean("linkable"));
    }

    @Test
    void passesOverASchemaWithNoActiveVersion() throws Exception
    {
        this.fixture.version(this.fixture.schemas().schema("draft"), "v1");
        this.fixture.question("/Schemas/draft/v1", "arms", "long");
        this.fixture.link(STUDY, "followUp", "/Schemas/draft");
        this.fixture.carryOver(AMENDMENT + ARMS, "/Schemas/draft/v1" + ARMS);

        assertEquals(0, this.gapsOf(STUDY).size());
        assertEquals(0, this.gapsOf(AMENDMENT).size());
    }

    private JsonArray gapsOf(final String version) throws IOException
    {
        final MockSlingJakartaHttpServletRequest request = this.context.jakartaRequest();
        request.setResource(this.fixture.get(version));
        final MockSlingJakartaHttpServletResponse response = new MockSlingJakartaHttpServletResponse();
        this.servlet.doGet(request, response);
        return Json.createReader(new StringReader(response.getOutputAsString())).readObject().getJsonArray("gaps");
    }

    private JsonObject json(final String text)
    {
        return Json.createReader(new StringReader(text.replace('\'', '"'))).readObject();
    }
}
