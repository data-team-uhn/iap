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
package io.uhndata.iap.workflows.testing;

import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.SortedMap;

import javax.xml.parsers.ParserConfigurationException;

import jakarta.json.Json;
import jakarta.json.JsonArray;
import jakarta.json.JsonArrayBuilder;
import jakarta.json.JsonNumber;
import jakarta.json.JsonObject;
import jakarta.json.JsonObjectBuilder;
import jakarta.json.JsonString;
import jakarta.json.JsonValue;

import org.apache.jackrabbit.oak.api.PropertyState;
import org.apache.jackrabbit.oak.api.Type;
import org.apache.jackrabbit.oak.plugins.memory.EmptyNodeState;
import org.apache.jackrabbit.oak.spi.state.ChildNodeEntry;
import org.apache.jackrabbit.oak.spi.state.NodeBuilder;
import org.apache.jackrabbit.oak.spi.state.NodeState;
import org.xml.sax.SAXException;

import io.uhndata.iap.workflows.WorkflowDefinitionUtils;

/**
 * Derives a shipped version's flow nodes from its diagram, as the repository does when the diagram is installed.
 * Each diagram goes through the same {@link WorkflowDefinitionUtils#parse}, against the shipped vocabulary. The
 * result is written out the way a descriptor would declare it.
 *
 * @version $Id$
 * @since 0.1.0
 */
final class DiagramParser
{
    private static final String VOCABULARY_PATH = "/WorkflowTypes";

    private static final String PRIMARY_TYPE = "jcr:primaryType";

    /** The node type of a parameter structure, which keeps its children in the order it lists them. */
    private static final String ORDERED_NODETYPE = "nt:unstructured";

    private static final String CHILD_ORDER = ":childOrder";

    /** How a Sling initial content descriptor writes a JCR reference: the property name, prefixed. */
    private static final String REFERENCE_PREFIX = "jcr:reference:";

    /** The author the parse records, standing in for the service user that loads initial content. */
    private static final String AUTHOR = "admin";

    private final NodeState repository;

    /**
     * Prepares the repository a parse reads: the vocabulary, and the node type registry that says what the types it
     * names are.
     *
     * @param vocabulary the vocabulary entries, by name
     */
    DiagramParser(final SortedMap<String, JsonObject> vocabulary)
    {
        final NodeBuilder root = VocabularyFixture.repository();
        final NodeBuilder types = root.child(VocabularyFixture.WORKFLOW_TYPES);
        vocabulary.forEach((name, entry) -> {
            final NodeBuilder node = types.child(name);
            // The identity a parsed reference points at. Turning it back into the entry's path needs it to be one.
            node.setProperty("jcr:uuid", VocabularyFixture.id(VOCABULARY_PATH + "/" + name));
            load(entry, node);
        });
        this.repository = root.getNodeState();
    }

    /**
     * Parses one version's diagram.
     *
     * @param diagram the version's {@code bpmn.xml}
     * @param version the version's name, which the parse's problems are reported against
     * @return the flow nodes, by name, as a descriptor would declare them
     * @throws IOException if the diagram cannot be read
     * @throws IllegalStateException if the diagram does not parse cleanly
     */
    JsonObject flowNodes(final Path diagram, final String version) throws IOException
    {
        final NodeBuilder parsed = EmptyNodeState.EMPTY_NODE.builder();
        final List<String> problems;
        try (InputStream xml = Files.newInputStream(diagram)) {
            problems = WorkflowDefinitionUtils.parse(xml, parsed, this.repository,
                NodeTypesFixture.nodeTypesOf(this.repository), AUTHOR, version).problems();
        } catch (final ParserConfigurationException | SAXException e) {
            throw new IllegalStateException(diagram + " cannot be parsed", e);
        }
        if (!problems.isEmpty()) {
            throw new IllegalStateException(diagram + " does not parse cleanly: " + String.join("; ", problems));
        }
        final JsonObjectBuilder nodes = Json.createObjectBuilder();
        for (final ChildNodeEntry child : parsed.getNodeState().getChildNodeEntries()) {
            nodes.add(child.getName(), toJson(child.getNodeState()));
        }
        return nodes.build();
    }

    /**
     * Writes a parsed node as a descriptor declares it. A reference names the vocabulary entry's path. Hidden
     * properties, such as a structure's {@code :childOrder}, are left out: the descriptor's own order says it.
     */
    private JsonObject toJson(final NodeState node)
    {
        final JsonObjectBuilder json = Json.createObjectBuilder();
        for (final PropertyState property : node.getProperties()) {
            final String name = property.getName();
            if (name.startsWith(":")) {
                continue;
            }
            if (Type.REFERENCE.equals(property.getType())) {
                json.add(REFERENCE_PREFIX + name, VOCABULARY_PATH + "/" + entryName(property.getValue(Type.STRING)));
            } else if (property.isArray()) {
                final JsonArrayBuilder values = Json.createArrayBuilder();
                property.getValue(Type.STRINGS).forEach(values::add);
                json.add(name, values);
            } else {
                json.add(name, scalar(property));
            }
        }
        for (final String child : childOrder(node)) {
            json.add(child, toJson(node.getChildNode(child)));
        }
        return json.build();
    }

    private static Iterable<String> childOrder(final NodeState node)
    {
        return node.hasProperty(CHILD_ORDER) ? node.getNames(CHILD_ORDER) : node.getChildNodeNames();
    }

    private static JsonValue scalar(final PropertyState property)
    {
        final Type<?> type = property.getType();
        if (Type.BOOLEAN.equals(type)) {
            return property.getValue(Type.BOOLEAN) ? JsonValue.TRUE : JsonValue.FALSE;
        }
        if (Type.LONG.equals(type)) {
            return Json.createValue(property.getValue(Type.LONG));
        }
        if (Type.DOUBLE.equals(type)) {
            return Json.createValue(property.getValue(Type.DOUBLE));
        }
        return Json.createValue(property.getValue(Type.STRING));
    }

    private String entryName(final String uuid)
    {
        for (final ChildNodeEntry entry : this.repository.getChildNode(VocabularyFixture.WORKFLOW_TYPES)
            .getChildNodeEntries()) {
            if (uuid.equals(entry.getNodeState().getString("jcr:uuid"))) {
                return entry.getName();
            }
        }
        throw new IllegalStateException("The parse points at " + uuid + ", which is no vocabulary entry");
    }

    /**
     * Builds the node a descriptor declares, as loading it into the repository would. A nested object is a child
     * node. Everything else is a property, in the JCR type the descriptor's own syntax and JSON's types say it is.
     * A structure records the order of its entries, as Oak does for an orderable node.
     */
    private static void load(final JsonObject json, final NodeBuilder node)
    {
        final List<String> children = new ArrayList<>();
        for (final Map.Entry<String, JsonValue> entry : json.entrySet()) {
            final String name = entry.getKey();
            final JsonValue value = entry.getValue();
            if (value instanceof final JsonObject child) {
                children.add(name);
                load(child, node.child(name));
            } else if (PRIMARY_TYPE.equals(name)) {
                node.setProperty(name, ((JsonString) value).getString(), Type.NAME);
            } else if (name.startsWith(REFERENCE_PREFIX)) {
                node.setProperty(name.substring(REFERENCE_PREFIX.length()),
                    VocabularyFixture.id(((JsonString) value).getString()), Type.REFERENCE);
            } else if (value instanceof final JsonArray array) {
                node.setProperty(name, array.stream().map(DiagramParser::text).toList(), Type.STRINGS);
            } else {
                setSingleValue(node, name, value);
            }
        }
        if (!children.isEmpty() && ORDERED_NODETYPE.equals(json.getString(PRIMARY_TYPE, null))) {
            node.setProperty(CHILD_ORDER, children, Type.NAMES);
        }
    }

    private static void setSingleValue(final NodeBuilder node, final String name, final JsonValue value)
    {
        switch (value.getValueType()) {
            case TRUE -> node.setProperty(name, true);
            case FALSE -> node.setProperty(name, false);
            case NUMBER -> node.setProperty(name, ((JsonNumber) value).longValue());
            case NULL -> node.removeProperty(name);
            default -> node.setProperty(name, text(value));
        }
    }

    private static String text(final JsonValue value)
    {
        return value instanceof final JsonString string ? string.getString() : value.toString();
    }
}
