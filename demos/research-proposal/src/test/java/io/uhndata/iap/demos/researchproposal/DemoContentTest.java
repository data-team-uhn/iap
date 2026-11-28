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
package io.uhndata.iap.demos.researchproposal;

import java.io.IOException;
import java.io.InputStream;
import java.io.StringReader;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.TreeSet;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import java.util.stream.IntStream;
import java.util.stream.Stream;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

import javax.xml.parsers.DocumentBuilderFactory;

import jakarta.json.Json;
import jakarta.json.JsonObject;
import jakarta.json.JsonString;
import jakarta.json.JsonValue;

import org.junit.jupiter.api.Test;
import org.w3c.dom.Document;
import org.w3c.dom.Element;
import org.w3c.dom.NodeList;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Checks that the demo's schemas, workflows and template name each other correctly. Nothing else reads this content
 * before it is installed, and a wrong name only shows at runtime: a condition that never holds, or a generation
 * that fails.
 *
 * @version $Id$
 * @since 0.1.0
 */
class DemoContentTest
{
    private static final Path CONTENT = Path.of("src/main/resources/SLING-INF/content");

    private static final String BPMN = "http://www.omg.org/spec/BPMN/20100524/MODEL";

    private static final String BPMN_DI = "http://www.omg.org/spec/BPMN/20100524/DI";

    private static final String PRIMARY_TYPE = "jcr:primaryType";

    private static final String ELEMENT_ID = "elementId";

    private static final String SEQUENCE_FLOW = "wf:SequenceFlow";

    private static final String VERSION = "v1";

    private static final List<String> SCHEMAS = List.of("researchProposal", "pfq", "ethicsReviewDemo");

    private static final Pattern TEMPLATE_TAG = Pattern.compile("submission\\.answers\\.([A-Za-z0-9_.]+)");

    @Test
    void answerOperandsNameQuestionsOfTheSchema() throws IOException
    {
        for (final String name : SCHEMAS) {
            final JsonObject schema = readSchemaVersion(name);
            for (final String path : listOperands(name, "answer")) {
                final JsonObject question = resolve(schema, path.split("/"));
                assertEquals("sch:Question", question == null ? null : question.getString(PRIMARY_TYPE, null),
                    name + " has no question " + path);
            }
        }
    }

    @Test
    void validationOperandsNameValidationsOfTheSchema() throws IOException
    {
        for (final String name : SCHEMAS) {
            final JsonObject schema = readSchemaVersion(name);
            for (final String validation : listOperands(name, "validation")) {
                final JsonObject requirement = resolve(schema, validation);
                assertEquals("sch:ValidationRequirement",
                    requirement == null ? null : requirement.getString(PRIMARY_TYPE, null),
                    name + " has no validation " + validation);
            }
        }
    }

    @Test
    void templateTagsNameQuestionsOfTheSchema() throws Exception
    {
        final JsonObject schema = readSchemaVersion("researchProposal");
        final Set<String> tags = readTemplateTags(
            CONTENT.resolve("Schemas/researchProposal/v1/generatedProposal/template"));

        assertFalse(tags.isEmpty(), "The template holds no tag");
        for (final String tag : tags) {
            final JsonObject question = resolve(schema, tag.split("\\."));
            assertEquals("sch:Question", question == null ? null : question.getString(PRIMARY_TYPE, null),
                "The template names no question " + tag);
        }
    }

    @Test
    void workflowsMatchTheirDiagrams() throws Exception
    {
        for (final String name : List.of("researchProposal", "pfq", "ethicsReview")) {
            final JsonObject version = readContent("Workflows/" + name + ".json").getJsonObject(VERSION);
            final Document diagram = readXml(CONTENT.resolve("Workflows/" + name + "/v1/bpmn.xml"));
            final Set<String> inJson = new TreeSet<>();
            final Set<String> targets = new TreeSet<>();
            collectElements(version, inJson, targets);
            final Element process = (Element) diagram.getElementsByTagNameNS(BPMN, "process").item(0);
            final Set<String> inDiagram = listChildIds(process);

            assertEquals(inDiagram, inJson, name + ": the JSON and the diagram hold different elements");
            assertTrue(inJson.containsAll(targets), name + ": an arc leads to no element");
            assertEquals(inDiagram, listDrawnElements(diagram), name + ": an element is not drawn");
        }
    }

    private static JsonObject readSchemaVersion(final String name) throws IOException
    {
        return readContent("Schemas/" + name + ".json").getJsonObject(VERSION);
    }

    /** The values of every condition operand of a source, in a schema and in the workflow its version runs. */
    private static Set<String> listOperands(final String schemaName, final String source) throws IOException
    {
        final JsonObject schema = readSchemaVersion(schemaName);
        final String workflow = schema.getString("jcr:reference:workflow").replaceAll("^/|/v1$", "");
        final Set<String> values = new TreeSet<>();
        collectOperands(schema, source, values);
        collectOperands(readContent(workflow + ".json"), source, values);
        return values;
    }

    private static void collectOperands(final JsonValue value, final String source, final Set<String> values)
    {
        if (value.getValueType() == JsonValue.ValueType.ARRAY) {
            value.asJsonArray().forEach(item -> collectOperands(item, source, values));
            return;
        }
        if (value.getValueType() != JsonValue.ValueType.OBJECT) {
            return;
        }
        final JsonObject node = value.asJsonObject();
        if (source.equals(node.getString("source", null)) && node.containsKey("value")) {
            node.getJsonArray("value").getValuesAs(JsonString.class).forEach(item -> values.add(item.getString()));
        }
        node.values().forEach(child -> collectOperands(child, source, values));
    }

    private static JsonObject resolve(final JsonObject root, final String... names)
    {
        JsonObject node = root;
        for (final String name : names) {
            final JsonValue child = node.get(name);
            if (child == null || child.getValueType() != JsonValue.ValueType.OBJECT) {
                return null;
            }
            node = child.asJsonObject();
        }
        return node;
    }

    /** Collects every element id and every arc target, boundary events and the arcs inside them included. */
    private static void collectElements(final JsonObject node, final Set<String> ids, final Set<String> targets)
    {
        node.values().stream()
            .filter(child -> child.getValueType() == JsonValue.ValueType.OBJECT)
            .map(JsonValue::asJsonObject)
            .filter(child -> child.containsKey(ELEMENT_ID))
            .forEach(child -> {
                ids.add(child.getString(ELEMENT_ID));
                if (SEQUENCE_FLOW.equals(child.getString(PRIMARY_TYPE, null))) {
                    targets.add(child.getString("targetRef"));
                }
                collectElements(child, ids, targets);
            });
    }

    private static Set<String> listChildIds(final Element process)
    {
        final NodeList children = process.getChildNodes();
        return IntStream.range(0, children.getLength())
            .mapToObj(children::item)
            .filter(Element.class::isInstance)
            .map(child -> ((Element) child).getAttribute("id"))
            .filter(id -> !id.isEmpty())
            .collect(Collectors.toCollection(TreeSet::new));
    }

    private static Set<String> listDrawnElements(final Document diagram)
    {
        return Stream.of("BPMNShape", "BPMNEdge")
            .flatMap(tag -> {
                final NodeList drawn = diagram.getElementsByTagNameNS(BPMN_DI, tag);
                return IntStream.range(0, drawn.getLength())
                    .mapToObj(index -> ((Element) drawn.item(index)).getAttribute("bpmnElement"));
            })
            .collect(Collectors.toCollection(TreeSet::new));
    }

    /** The answer paths the template's tags name, read from its text with the XML markup taken out. */
    private static Set<String> readTemplateTags(final Path template) throws IOException
    {
        final List<String> texts = new ArrayList<>();
        try (InputStream file = Files.newInputStream(template); ZipInputStream zip = new ZipInputStream(file)) {
            for (ZipEntry entry = zip.getNextEntry(); entry != null; entry = zip.getNextEntry()) {
                if (entry.getName().startsWith("word/") && entry.getName().endsWith(".xml")) {
                    final String xml = StandardCharsets.UTF_8.decode(ByteBuffer.wrap(zip.readAllBytes())).toString();
                    texts.add(xml.replaceAll("<[^>]+>", ""));
                }
            }
        }
        final Set<String> tags = new HashSet<>();
        for (final String text : texts) {
            final Matcher tag = TEMPLATE_TAG.matcher(text);
            while (tag.find()) {
                tags.add(tag.group(1));
            }
        }
        return tags;
    }

    /** Reads content JSON, which allows line comments as Sling's initial content loader does. */
    private static JsonObject readContent(final String path) throws IOException
    {
        final String text = Files.readString(CONTENT.resolve(path)).replaceAll("(?m)^\\s*//.*$", "");
        try (var reader = Json.createReader(new StringReader(text))) {
            return reader.readObject();
        }
    }

    private static Document readXml(final Path path) throws Exception
    {
        final DocumentBuilderFactory factory = DocumentBuilderFactory.newInstance();
        factory.setNamespaceAware(true);
        factory.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
        return factory.newDocumentBuilder().parse(path.toFile());
    }
}
