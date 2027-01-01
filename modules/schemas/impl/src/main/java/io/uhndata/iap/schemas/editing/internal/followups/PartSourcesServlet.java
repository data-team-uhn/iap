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
import java.util.List;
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

import io.uhndata.iap.schemas.editing.internal.PartNames;
import io.uhndata.iap.schemas.models.Schema;
import io.uhndata.iap.schemas.models.SchemaPart;
import io.uhndata.iap.schemas.models.SchemaVersion;
import io.uhndata.iap.utils.JsonResponses;

/**
 * Says what each part of a follow-up's version starts from and what it could start from, as {@code GET
 * <version>.partSources.json}. The {@code originals} are the schemas that offer the follow-up and have an active
 * version, with the parts of that version whose type can carry over. A part's {@code choices} are the places of those
 * it can start from, by original. Its {@code sources} are what it has links to now in each schema, from the newest
 * version to the oldest, whether or not the schema still offers the follow-up. A link {@code carriesOver} unless the
 * two parts have come to take different answers. A part with no links is left out if its type cannot start from
 * another, or if there are no originals.
 *
 * {@snippet lang=json :
 * {"status": "ok",
 *  "originals": [{"path": "/Schemas/study", "title": "Study", "version": "/Schemas/study/v2",
 *    "parts": [{"place": "form/arms", "name": "How many arms?"}]}],
 *  "parts": [{"path": "/Schemas/amendment/v1/form/arms",
 *    "choices": {"/Schemas/study": ["form/arms"]},
 *    "sources": [{"path": "/Schemas/study", "title": "Study", "links": [
 *      {"version": "2.0", "active": true, "carriesOver": true, "place": "form/arms", "name": "How many arms?"}]}]}]}
 * }
 *
 * @version $Id$
 * @since 0.1.0
 */
@Component(service = { Servlet.class })
@SlingServletResourceTypes(
    resourceTypes = SchemaVersion.RESOURCE_TYPE,
    selectors = PartSourcesServlet.SOURCES_SELECTOR,
    extensions = "json",
    methods = { HttpConstants.METHOD_GET })
public class PartSourcesServlet extends SlingJakartaSafeMethodsServlet
{
    /** The selector this servlet answers. */
    static final String SOURCES_SELECTOR = "partSources";

    private static final long serialVersionUID = 1L;

    private static final String PATH_KEY = "path";

    private static final String VERSION_KEY = "version";

    private static final String PARTS_KEY = "parts";

    @Override
    protected void doGet(final SlingJakartaHttpServletRequest request, final SlingJakartaHttpServletResponse response)
        throws IOException
    {
        final SchemaVersion version = Objects.requireNonNull(request.getResource().adaptTo(SchemaVersion.class),
            "The servlet is bound to schema versions, which adapt to their model");
        final List<Original> originals = Original.findOriginalsOf(version.requireSchema());
        final JsonArrayBuilder describedOriginals = Json.createArrayBuilder();
        originals.forEach(original -> describedOriginals.add(describeOriginal(original)));
        final JsonArrayBuilder parts = Json.createArrayBuilder();
        CarriedPart.readPartsOf(version).stream()
            .filter(part -> part.hasSources() || isLinkable(part, originals))
            .forEach(part -> parts.add(describePart(part, originals)));
        JsonResponses.write(response, HttpServletResponse.SC_OK, "ok", Json.createObjectBuilder()
            .add("originals", describedOriginals)
            .add(PARTS_KEY, parts));
    }

    private static boolean isLinkable(final CarriedPart part, final List<Original> originals)
    {
        return !originals.isEmpty() && part.getPart().mayCarryOver();
    }

    private static JsonObjectBuilder describeOriginal(final Original original)
    {
        final JsonArrayBuilder parts = Json.createArrayBuilder();
        original.parts().forEach(part -> parts.add(describePlace(part, original.version())));
        return describeSchema(original.schema())
            .add(VERSION_KEY, original.version().getPath())
            .add(PARTS_KEY, parts);
    }

    private static JsonObjectBuilder describePart(final CarriedPart part, final List<Original> originals)
    {
        final JsonObjectBuilder choices = Json.createObjectBuilder();
        originals.forEach(original -> choices.add(original.schema().getPath(),
            Json.createArrayBuilder(original.findChoicesFor(part.getPart()).stream()
                .map(choice -> placeOf(choice, original.version()))
                .toList())));
        final JsonArrayBuilder sources = Json.createArrayBuilder();
        part.getSourceSchemas().forEach(schema -> sources.add(describeLinksInto(schema, part)));
        return Json.createObjectBuilder()
            .add(PATH_KEY, part.getPart().getPath())
            .add("choices", choices)
            .add("sources", sources);
    }

    private static JsonObjectBuilder describeLinksInto(final Schema schema, final CarriedPart part)
    {
        final JsonArrayBuilder links = Json.createArrayBuilder();
        schema.getVersionsNewestFirst().forEach(version -> part.findSourcesIn(version)
            .forEach(source -> links.add(describePlace(source, version)
                .add(VERSION_KEY, Objects.toString(version.getVersion(), version.getName()))
                .add("active", version.isActive())
                .add("carriesOver", part.getPart().isCompatibleWith(source)))));
        return describeSchema(schema).add("links", links);
    }

    private static JsonObjectBuilder describeSchema(final Schema schema)
    {
        return Json.createObjectBuilder()
            .add(PATH_KEY, schema.getPath())
            .add("title", Objects.toString(schema.getTitle(), schema.getName()));
    }

    private static JsonObjectBuilder describePlace(final SchemaPart part, final SchemaVersion version)
    {
        final String place = placeOf(part, version);
        return Json.createObjectBuilder()
            .add("place", place)
            .add("name", PartNames.find(name -> part.get(name, String.class)).orElse(place));
    }

    private static String placeOf(final SchemaPart part, final SchemaVersion version)
    {
        return PartNames.pathIn(part.getPath(), version.getPath());
    }
}
