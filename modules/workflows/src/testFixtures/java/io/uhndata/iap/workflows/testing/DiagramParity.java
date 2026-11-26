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
import java.util.Calendar;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.SortedMap;
import java.util.TreeSet;

import javax.jcr.RepositoryException;
import javax.xml.parsers.ParserConfigurationException;

import jakarta.json.JsonArray;
import jakarta.json.JsonNumber;
import jakarta.json.JsonObject;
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
 * Compares a shipped definition's diagrams with the nodes its descriptor declares. The flow nodes are written by hand
 * in the descriptor, which is not {@code bpmnAuthoritative}, so that a reparse cannot throw them away. The diagram
 * beside each version is what an author opens in the editor. Nothing in the platform forces the two to agree, so
 * this does: each diagram is parsed through the same {@link WorkflowDefinitionUtils#parse} the repository uses, and
 * what it produces is compared with the descriptor, node by node and property by property.
 *
 * @version $Id$
 * @since 0.1.0
 */
final class DiagramParity
{
    private static final String VOCABULARY_PATH = "/WorkflowTypes";

    private static final String PRIMARY_TYPE = "jcr:primaryType";

    private static final String VERSION_NODETYPE = "wf:WorkflowVersion";

    /** The node type of a parameter structure, which keeps its children in the order it lists them. */
    private static final String ORDERED_NODETYPE = "nt:unstructured";

    private static final String CHILD_ORDER = ":childOrder";

    private static final String BPMN_XML = "bpmn.xml";

    /** The boundary event property whose only source is the diagram's {@code cancelActivity} attribute. */
    private static final String CANCEL_ACTIVITY = "cancelActivity";

    /** How a Sling initial content descriptor writes a JCR reference: the property name, prefixed. */
    private static final String REFERENCE_PREFIX = "jcr:reference:";

    /** The author the parse records, standing in for the service user that loads initial content. */
    private static final String AUTHOR = "admin";

    /**
     * What a descriptor and a parse are allowed to disagree about, each for a reason of its own.
     *
     * <p>{@code jcr:created} is stamped by whichever of the two wrote the node. {@code jcr:uuid} is the
     * repository's, and no descriptor names one. {@code catching} is autocreated and protected by every event node
     * type, so a descriptor never sets it and the parse has nothing to set. {@code bpmnXmlParsedHash} is recorded
     * on the version by the editor that drives the parse, not by the parse.</p>
     *
     * <p>{@code cancelActivity} is the one compared conditionally rather than ignored outright; see
     * {@link #defaultedCancelActivity}, and {@code :childOrder} where the parse keeps an order; see
     * {@link #unorderedByTheParse}. Everything else - the element ids, the labels, the arcs, the typed
     * parameters, the order of a structure's entries, and which vocabulary entry each node points at - has to
     * match.</p>
     */
    private static final Set<String> IGNORED_PROPERTIES =
        Set.of("jcr:created", "jcr:uuid", "catching", "bpmnXmlParsedHash");

    private final NodeState repository;

    private final Map<String, String> entryNames;

    /**
     * Prepares the repository a parse reads: the vocabulary, and the node type registry that says what the types it
     * names are.
     *
     * @param vocabulary the vocabulary entries, by name
     */
    DiagramParity(final SortedMap<String, JsonObject> vocabulary)
    {
        final NodeBuilder root = VocabularyFixture.repository();
        final NodeBuilder types = root.child(VocabularyFixture.WORKFLOW_TYPES);
        vocabulary.forEach((name, entry) -> {
            final NodeBuilder node = types.child(name);
            // The identity a descriptor's jcr:reference: property points at, mapped from the path the same way on
            // both sides. Neither an initial content load nor a test can pick the repository's own uuids.
            node.setProperty("jcr:uuid", VocabularyFixture.id(VOCABULARY_PATH + "/" + name));
            load(entry, node);
        });
        this.repository = root.getNodeState();
        this.entryNames = new LinkedHashMap<>();
        for (final ChildNodeEntry entry : this.repository.getChildNode(VocabularyFixture.WORKFLOW_TYPES)
            .getChildNodeEntries()) {
            this.entryNames.put(entry.getNodeState().getString("jcr:uuid"), entry.getName());
        }
    }

    /**
     * Parses every version's diagram and reports how each differs from the descriptor.
     *
     * @param definition the definition's descriptor
     * @param versions the folder holding a subfolder per version, each with its {@code bpmn.xml}
     * @return the differences; empty when every diagram says what the descriptor says
     * @throws IOException if a diagram cannot be read
     */
    List<String> differences(final JsonObject definition, final Path versions) throws IOException
    {
        final List<String> differences = new ArrayList<>();
        int checked = 0;
        for (final Map.Entry<String, JsonValue> entry : definition.entrySet()) {
            if (isVersion(entry.getValue())) {
                checked++;
                compare(entry.getKey(), (JsonObject) entry.getValue(), versions.resolve(entry.getKey()),
                    differences);
            }
        }
        if (checked == 0) {
            differences.add("no " + VERSION_NODETYPE + " is declared");
        }
        return differences;
    }

    /**
     * Parses one version's diagram into a fresh version node, and compares it with the descriptor's. A definition
     * that only half translates is a failure too, so what the parse said about the diagram counts as well as what
     * it produced from it.
     */
    private void compare(final String version, final JsonObject declared, final Path folder,
        final List<String> differences) throws IOException
    {
        final Path diagram = folder.resolve(BPMN_XML);
        if (!Files.isRegularFile(diagram)) {
            differences.add(version + " ships no " + BPMN_XML + " to derive its flow nodes from");
            return;
        }
        final NodeBuilder expected = EmptyNodeState.EMPTY_NODE.builder();
        load(declared, expected);
        try {
            // What loading the descriptor through the JCR API would add
            NodeTypesFixture.nodeTypesOf(this.repository).autoCreateItems(expected, AUTHOR, Calendar.getInstance());
        } catch (final RepositoryException e) {
            differences.add(version + ": the node types refuse the descriptor: " + e.getMessage());
            return;
        }
        final NodeBuilder actual = EmptyNodeState.EMPTY_NODE.builder();
        try (InputStream xml = Files.newInputStream(diagram)) {
            WorkflowDefinitionUtils.parse(xml, actual, this.repository, NodeTypesFixture.nodeTypesOf(this.repository),
                AUTHOR, version).lines().forEach(problem -> differences.add(version + ": the parse reported "
                    + problem));
        } catch (final ParserConfigurationException | SAXException e) {
            differences.add(version + ": the diagram cannot be parsed: " + e.getMessage());
            return;
        }
        // Only the children. Everything else a version carries, such as its tags and its description, is the
        // descriptor's own, and no diagram says anything about it.
        compareChildren(expected.getNodeState(), actual.getNodeState(), version, differences);
    }

    /** Compares the flow nodes and arcs on both sides, by name rather than by position. */
    private void compareChildren(final NodeState expected, final NodeState actual, final String path,
        final List<String> differences)
    {
        final Set<String> declared = childNames(expected);
        final Set<String> parsed = childNames(actual);
        declared.stream().filter(name -> !parsed.contains(name))
            .forEach(name -> differences.add(path + "/" + name + " is declared but the diagram produces no such"
                + " node"));
        parsed.stream().filter(name -> !declared.contains(name))
            .forEach(name -> differences.add(path + "/" + name + " is produced by the diagram but not declared"));
        declared.stream().filter(parsed::contains).forEach(name -> {
            final String child = path + "/" + name;
            compareProperties(expected.getChildNode(name), actual.getChildNode(name), child, differences);
            compareChildren(expected.getChildNode(name), actual.getChildNode(name), child, differences);
        });
    }

    private void compareProperties(final NodeState expected, final NodeState actual, final String path,
        final List<String> differences)
    {
        final Map<String, String> declared = properties(expected);
        final Map<String, String> parsed = properties(actual);
        final Set<String> names = new TreeSet<>(declared.keySet());
        names.addAll(parsed.keySet());
        names.stream()
            .filter(name -> !defaultedCancelActivity(name, expected, actual))
            .filter(name -> !unorderedByTheParse(name, actual))
            .filter(name -> !Objects.equals(declared.get(name), parsed.get(name)))
            .forEach(name -> differences.add(path + " @" + name + ": declared "
                + declared.getOrDefault(name, "nothing") + ", parsed " + parsed.getOrDefault(name, "nothing")));
    }

    /**
     * Whether a difference about {@code cancelActivity} is only the node type's own default being spelled out. The
     * parse writes it exactly when the diagram declares {@code cancelActivity}. A descriptor restating the default
     * where the diagram says nothing agrees with it. A descriptor claiming anything else does not.
     */
    private static boolean defaultedCancelActivity(final String name, final NodeState expected,
        final NodeState actual)
    {
        return CANCEL_ACTIVITY.equals(name) && !actual.hasProperty(CANCEL_ACTIVITY)
            && expected.getBoolean(CANCEL_ACTIVITY);
    }

    /**
     * Whether a difference about {@code :childOrder} is on a node whose order the parse does not keep. The parse
     * records the order of a structure's entries, which is meaningful, and not that of a node holding one structure.
     */
    private static boolean unorderedByTheParse(final String name, final NodeState actual)
    {
        return CHILD_ORDER.equals(name) && !actual.hasProperty(CHILD_ORDER);
    }

    /**
     * A node's properties as comparable text, each carrying its JCR type so that a single value stored where a
     * list belongs is a difference rather than a coincidence. A reference is rendered as the name of the
     * vocabulary entry it points at: a uuid tells nobody which entry a service task ended up on.
     */
    private Map<String, String> properties(final NodeState node)
    {
        final Map<String, String> result = new LinkedHashMap<>();
        for (final PropertyState property : node.getProperties()) {
            if (!IGNORED_PROPERTIES.contains(property.getName())) {
                result.put(property.getName(), render(property));
            }
        }
        return result;
    }

    private String render(final PropertyState property)
    {
        if (property.isArray()) {
            return property.getType() + " " + property.getValue(Type.STRINGS);
        }
        final String value = property.getValue(Type.STRING);
        if (Type.REFERENCE.equals(property.getType())) {
            return property.getType() + " " + this.entryNames.getOrDefault(value, "an unknown entry, " + value);
        }
        return property.getType() + " " + value;
    }

    private static Set<String> childNames(final NodeState node)
    {
        final Set<String> result = new TreeSet<>();
        node.getChildNodeNames().forEach(result::add);
        // The diagram is a child of the version in the repository, and is the parse's input rather than its output
        result.remove(BPMN_XML);
        return result;
    }

    private static boolean isVersion(final JsonValue value)
    {
        return value instanceof final JsonObject object
            && VERSION_NODETYPE.equals(object.getString(PRIMARY_TYPE, null));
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
                node.setProperty(name, array.stream().map(DiagramParity::text).toList(), Type.STRINGS);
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
