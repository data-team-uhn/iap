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

import io.uhndata.iap.tags.models.Taggable;

import static io.uhndata.iap.schemas.editing.internal.followups.FollowUpFixture.AMENDMENT;
import static io.uhndata.iap.schemas.editing.internal.followups.FollowUpFixture.AMENDMENT_SCHEMA;
import static io.uhndata.iap.schemas.editing.internal.followups.FollowUpFixture.OLD_STUDY;
import static io.uhndata.iap.schemas.editing.internal.followups.FollowUpFixture.STUDY;
import static io.uhndata.iap.schemas.editing.internal.followups.FollowUpFixture.STUDY_SCHEMA;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;

/**
 * Unit tests for {@link PartSourcesServlet}: what the parts of a version can start from, and what they do start from.
 *
 * @version $Id$
 * @since 0.1.0
 */
@ExtendWith(SlingContextExtension.class)
class PartSourcesServletTest
{
    private static final String ARMS = "/form/arms";

    private static final String GROUPS = "/form/groups";

    private final SlingContext context = new SlingContext(ResourceResolverType.JCR_OAK);

    private final PartSourcesServlet servlet = new PartSourcesServlet();

    private FollowUpFixture fixture;

    @BeforeEach
    void setUp() throws Exception
    {
        this.fixture = new FollowUpFixture(this.context);
        this.fixture.question(OLD_STUDY, "arms", "long");
        this.fixture.question(STUDY, "arms", "long");
        this.fixture.question(STUDY, "groups", "long");
        this.fixture.question(STUDY, "start", "date");
        this.fixture.question(AMENDMENT, "arms", "long");
    }

    @Test
    void offersThePartsOfTheActiveVersionThatTakeTheSameAnswer() throws Exception
    {
        this.fixture.offer(STUDY_SCHEMA, "Amendment", AMENDMENT_SCHEMA);

        assertEquals(this.json("{'status':'ok',"
            + "'originals':[{'path':'/Schemas/study','title':'The study schema','version':'/Schemas/study/v2','parts':["
            + "{'place':'form/arms','name':'The arms'},{'place':'form/groups','name':'The groups'},"
            + "{'place':'form/start','name':'The start'}]}],"
            + "'parts':[{'path':'/Schemas/amendment/v1/form/arms',"
            + "'choices':{'/Schemas/study':['form/arms','form/groups']},'sources':[]}]}"), this.sourcesOf(AMENDMENT));
    }

    @Test
    void namesWhatAPartStartsFromInEachVersionNewestFirst() throws Exception
    {
        this.fixture.offer(STUDY_SCHEMA, "Amendment", AMENDMENT_SCHEMA);
        this.fixture.carryOver(AMENDMENT + ARMS, OLD_STUDY + ARMS);
        this.fixture.carryOver(AMENDMENT + ARMS, STUDY + GROUPS);

        assertEquals(this.json("{'sources':[{'path':'/Schemas/study','title':'The study schema','links':["
            + "{'place':'form/groups','name':'The groups','version':'v2','active':true,'carriesOver':true},"
            + "{'place':'form/arms','name':'The arms','version':'v1','active':false,'carriesOver':true}]}]}")
            .getJsonArray("sources"),
            this.sourcesOf(AMENDMENT).getJsonArray("parts").getJsonObject(0).getJsonArray("sources"));
    }

    @Test
    void saysWhenTheTwoPartsNoLongerTakeTheSameAnswer() throws Exception
    {
        this.fixture.carryOver(AMENDMENT + ARMS, STUDY + "/form/start");

        final JsonObject link = this.sourcesOf(AMENDMENT).getJsonArray("parts").getJsonObject(0)
            .getJsonArray("sources").getJsonObject(0).getJsonArray("links").getJsonObject(0);

        assertEquals("The start", link.getString("name"));
        assertFalse(link.getBoolean("carriesOver"));
    }

    @Test
    void listsASchemaOnceHoweverManyKindsItOffers() throws Exception
    {
        this.fixture.offer(STUDY_SCHEMA, "Amendment", AMENDMENT_SCHEMA);
        this.fixture.offer(STUDY_SCHEMA, "Renewal", AMENDMENT_SCHEMA);

        assertEquals(1, this.sourcesOf(AMENDMENT).getJsonArray("originals").size());
    }

    @Test
    void stillNamesWhatAPartStartsFromOnceTheFollowUpIsNotOffered() throws Exception
    {
        this.fixture.carryOver(AMENDMENT + ARMS, STUDY + ARMS);

        final JsonObject answer = this.sourcesOf(AMENDMENT);

        assertEquals(JsonArray.EMPTY_JSON_ARRAY, answer.getJsonArray("originals"));
        final JsonObject part = answer.getJsonArray("parts").getJsonObject(0);
        assertEquals(JsonObject.EMPTY_JSON_OBJECT, part.getJsonObject("choices"));
        assertEquals(1, part.getJsonArray("sources").size());
    }

    @Test
    void listsNothingForASchemaThatIsNoFollowUp() throws Exception
    {
        // Linked in another way, and by content that is no schema
        this.fixture.link(STUDY_SCHEMA, "related", AMENDMENT_SCHEMA);
        this.fixture.link(STUDY + ARMS, "related", AMENDMENT_SCHEMA);

        this.assertNothingListed();
    }

    @Test
    void leavesOutASchemaWithNoActiveVersion() throws Exception
    {
        this.fixture.offer(STUDY_SCHEMA, "Amendment", AMENDMENT_SCHEMA);
        this.fixture.get(STUDY).adaptTo(Taggable.class).untag("active");

        this.assertNothingListed();
    }

    @Test
    void leavesOutAnArchivedSchema() throws Exception
    {
        this.fixture.offer(STUDY_SCHEMA, "Amendment", AMENDMENT_SCHEMA);
        this.context.create().resource("/Archive");
        this.fixture.move(STUDY_SCHEMA, "/Archive/study");

        this.assertNothingListed();
    }

    @Test
    void offersNothingToAPartOfATypeThatDoesNotCarryOver() throws Exception
    {
        this.fixture.offer(STUDY_SCHEMA, "Amendment", AMENDMENT_SCHEMA);
        this.fixture.carryOver(AMENDMENT + "/form", STUDY + "/form");

        final JsonObject form = this.sourcesOf(AMENDMENT).getJsonArray("parts").getJsonObject(0);

        assertEquals(AMENDMENT + "/form", form.getString("path"));
        assertEquals(this.json("{'/Schemas/study':[]}"), form.getJsonObject("choices"));
    }

    @Test
    void namesAPartWithoutATextByItsPlace() throws Exception
    {
        this.fixture.offer(STUDY_SCHEMA, "Amendment", AMENDMENT_SCHEMA);
        this.fixture.schemas().create(STUDY + "/form", "blank", "sch:Question",
            Map.of("text", " ", "dataType", "long"));

        final List<JsonObject> parts = this.sourcesOf(AMENDMENT).getJsonArray("originals").getJsonObject(0)
            .getJsonArray("parts").getValuesAs(JsonObject.class);

        assertEquals("form/blank", parts.get(parts.size() - 1).getString("name"));
    }

    private void assertNothingListed() throws Exception
    {
        assertEquals(this.json("{'status':'ok','originals':[],'parts':[]}"), this.sourcesOf(AMENDMENT));
    }

    private JsonObject sourcesOf(final String version) throws IOException
    {
        final MockSlingJakartaHttpServletRequest request = this.context.jakartaRequest();
        request.setResource(this.fixture.get(version));
        final MockSlingJakartaHttpServletResponse response = new MockSlingJakartaHttpServletResponse();
        this.servlet.doGet(request, response);
        return this.json(response.getOutputAsString());
    }

    private JsonObject json(final String text)
    {
        return Json.createReader(new StringReader(text.replace('\'', '"'))).readObject();
    }
}
