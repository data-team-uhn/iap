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
import java.util.Objects;

import jakarta.json.Json;
import jakarta.json.JsonArrayBuilder;
import jakarta.json.JsonObjectBuilder;
import jakarta.servlet.Servlet;
import jakarta.servlet.http.HttpServletResponse;

import org.apache.sling.api.SlingJakartaHttpServletRequest;
import org.apache.sling.api.SlingJakartaHttpServletResponse;
import org.apache.sling.api.servlets.HttpConstants;
import org.apache.sling.api.servlets.SlingJakartaSafeMethodsServlet;
import org.apache.sling.servlets.annotations.SlingServletResourceTypes;
import org.osgi.service.component.annotations.Component;

import io.uhndata.iap.content.models.Content;
import io.uhndata.iap.schemas.editing.internal.PartNames;
import io.uhndata.iap.schemas.models.SchemaVersion;
import io.uhndata.iap.utils.JsonResponses;

/**
 * Lists the parts that start empty in a follow-up, as {@code GET <version>.followUpGaps.json}. The version is the one
 * the original submission is on, or the follow-up's own. A part is {@code linkable} if linking the follow-ups again
 * would link it to a matching part.
 *
 * {@snippet lang=json :
 * {"status": "ok", "gaps": [{
 *   "followUp": {"path": "/Schemas/amendment/v1", "title": "Amendment", "version": "1.0"},
 *   "original": {"path": "/Schemas/study/v2", "title": "Study", "version": "2.0"},
 *   "parts": [{"path": "/Schemas/amendment/v1/form/arms", "name": "\"How many arms?\"", "linkable": false}]}]}
 * }
 *
 * @version $Id$
 * @since 0.1.0
 */
@Component(service = { Servlet.class })
@SlingServletResourceTypes(
    resourceTypes = SchemaVersion.RESOURCE_TYPE,
    selectors = FollowUpGapsServlet.GAPS_SELECTOR,
    extensions = "json",
    methods = { HttpConstants.METHOD_GET })
public class FollowUpGapsServlet extends SlingJakartaSafeMethodsServlet
{
    /** The selector this servlet answers. */
    static final String GAPS_SELECTOR = "followUpGaps";

    private static final long serialVersionUID = 1L;

    private static final String PATH_KEY = "path";

    @Override
    protected void doGet(final SlingJakartaHttpServletRequest request, final SlingJakartaHttpServletResponse response)
        throws IOException
    {
        final SchemaVersion version = Objects.requireNonNull(request.getResource().adaptTo(SchemaVersion.class),
            "The servlet is bound to schema versions, which adapt to their model");
        final JsonArrayBuilder gaps = Json.createArrayBuilder();
        FollowUpGap.findGapsAround(version).forEach(gap -> gaps.add(describe(gap)));
        JsonResponses.write(response, HttpServletResponse.SC_OK, "ok", Json.createObjectBuilder().add("gaps", gaps));
    }

    private static JsonObjectBuilder describe(final FollowUpGap gap)
    {
        final JsonArrayBuilder parts = Json.createArrayBuilder();
        gap.parts().forEach(part -> parts.add(describe(part, gap)));
        return Json.createObjectBuilder()
            .add("followUp", describe(gap.followUp()))
            .add("original", describe(gap.original()))
            .add("parts", parts);
    }

    private static JsonObjectBuilder describe(final SchemaVersion version)
    {
        return Json.createObjectBuilder()
            .add(PATH_KEY, version.getPath())
            .add("title", Objects.toString(version.requireSchema().getTitle(), ""))
            .add("version", Objects.toString(version.getVersion(), version.getName()));
    }

    private static JsonObjectBuilder describe(final CarriedPart carried, final FollowUpGap gap)
    {
        final Content part = carried.getPart();
        return Json.createObjectBuilder()
            .add(PATH_KEY, part.getPath())
            .add("name", PartNames.of(name -> part.get(name, String.class),
                PartNames.pathIn(part.getPath(), gap.followUp().getPath())))
            .add("linkable", carried.findMatchIn(gap.original()) != null);
    }
}
