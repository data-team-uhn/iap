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
import java.io.StringReader;
import java.io.UncheckedIOException;
import java.net.URI;
import java.net.URISyntaxException;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.nio.file.FileSystem;
import java.nio.file.FileSystems;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.SortedMap;
import java.util.TreeMap;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import java.util.stream.StreamSupport;

import javax.jcr.RepositoryException;

import jakarta.json.Json;
import jakarta.json.JsonObject;
import jakarta.json.JsonObjectBuilder;
import jakarta.json.JsonReader;
import jakarta.json.JsonString;
import jakarta.json.JsonValue;

import org.apache.sling.testing.mock.sling.context.SlingContextImpl;
import org.jetbrains.annotations.NotNull;

/**
 * The system workflows a module ships, read from its {@code SLING-INF/content}. Each version's flow nodes are parsed
 * from the diagram beside it, as the repository derives them. The vocabulary is every entry the modules on the test
 * classpath ship, since the platform installs them all, and a definition may use a step another module adds.
 *
 * <p>A module's tests use it through the {@code iap-workflows} test jar, in the module's {@code tests} profile. The
 * definitions answer questions about what a workflow does, and {@link #installIn} puts them in front of the real
 * engine to ask which one takes an event. A diagram that does not parse cleanly fails {@link #of}.</p>
 *
 * @version $Id$
 * @since 0.1.0
 */
public final class ShippedWorkflows
{
    private static final String CONTENT = "/SLING-INF/content";

    private static final String DEFINITIONS = CONTENT + "/SystemWorkflows";

    /** Where a module ships its vocabulary entries. */
    private static final String VOCABULARY = "SLING-INF/content/WorkflowTypes";

    /** The workflows module ships its own one folder deeper, so that Sling loads them as {@code /WorkflowTypes}. */
    private static final String NESTED_VOCABULARY = "WorkflowTypes";

    private static final String JSON_SUFFIX = ".json";

    /** Where a module ships its resource types, one folder each, beside its workflows. */
    private static final String RESOURCE_TYPES = "libs";

    private static final String RESOURCE_TYPE_DESCRIPTOR = "ROOT.json";

    private static final String FIRST_VERSION = "v1";

    private static final String START = "requested";

    private static final String PRIMARY_TYPE = "jcr:primaryType";

    private static final String ACTIVITY = "wf:Activity";

    private static final String VERSION = "wf:WorkflowVersion";

    private static final String DIAGRAM = "bpmn.xml";

    private static final String BPMN_AUTHORITATIVE_PROPERTY = "bpmnAuthoritative";

    private final Path definitionsFolder;

    private final SortedMap<String, JsonObject> definitions;

    private final SortedMap<String, JsonObject> vocabulary;

    private ShippedWorkflows(final Path definitionsFolder, final SortedMap<String, JsonObject> definitions,
        final SortedMap<String, JsonObject> vocabulary)
    {
        this.definitionsFolder = definitionsFolder;
        this.definitions = definitions;
        this.vocabulary = vocabulary;
    }

    /**
     * Reads the system workflows a module ships.
     *
     * @param shipper a class of the module, whose class path holds its content
     * @return what the module ships
     * @throws IOException if a descriptor or a diagram cannot be read
     * @throws IllegalStateException if a diagram does not parse cleanly
     */
    @NotNull
    public static ShippedWorkflows of(@NotNull final Class<?> shipper) throws IOException
    {
        final Path folder = definitionsFolderOf(shipper);
        final SortedMap<String, JsonObject> vocabulary = vocabularyOnClasspath();
        final DiagramParser parser = new DiagramParser(vocabulary);
        final SortedMap<String, JsonObject> definitions = new TreeMap<>();
        for (final Map.Entry<String, JsonObject> descriptor : descriptorsIn(folder).entrySet()) {
            definitions.put(descriptor.getKey(),
                withParsedVersions(descriptor.getValue(), folder.resolve(descriptor.getKey()), parser));
        }
        return new ShippedWorkflows(folder, definitions, vocabulary);
    }

    /**
     * The names of the definitions, as their files and nodes are named.
     *
     * @return the names in alphabetical order
     */
    @NotNull
    public List<String> names()
    {
        return List.copyOf(this.definitions.keySet());
    }

    /**
     * A definition's first version, as the module ships it.
     *
     * @param name the definition's name
     * @return the {@code v1} object of its descriptor
     */
    @NotNull
    public JsonObject firstVersion(@NotNull final String name)
    {
        return Objects.requireNonNull(definition(name).getJsonObject(FIRST_VERSION), () -> name + " has no v1");
    }

    /**
     * The resource type a definition's first version is aimed at.
     *
     * @param name the definition's name
     * @return its {@code targetResourceType}
     */
    @NotNull
    public String targetType(@NotNull final String name)
    {
        return firstVersion(name).getString("targetResourceType");
    }

    /**
     * Who may start a definition.
     *
     * @param name the definition's name
     * @return the performers its start event admits, as the descriptor lists them
     */
    @NotNull
    public List<String> performers(@NotNull final String name)
    {
        final JsonObject start = Objects.requireNonNull(firstVersion(name).getJsonObject(START),
            () -> name + " has no start event called " + START);
        return start.getJsonArray("performers").getValuesAs(value -> ((JsonString) value).getString());
    }

    /**
     * The service tasks of a definition's first version.
     *
     * @param name the definition's name
     * @return the activities
     */
    @NotNull
    public List<JsonObject> activities(@NotNull final String name)
    {
        return firstVersion(name).values().stream()
            .filter(node -> node.getValueType() == JsonValue.ValueType.OBJECT)
            .map(JsonValue::asJsonObject)
            .filter(node -> ACTIVITY.equals(node.getString(PRIMARY_TYPE, null)))
            .toList();
    }

    /**
     * The steps a definition runs.
     *
     * @param name the definition's name
     * @return the handlers its service tasks name; empty if it has none
     */
    @NotNull
    public Set<String> handlers(@NotNull final String name)
    {
        return activities(name).stream().map(activity -> activity.getString("handler")).collect(Collectors.toSet());
    }

    /**
     * Puts the module's resource types, the vocabulary and the definitions in a context's repository. A context built
     * with {@link WorkflowPlugins#ENGINE} on {@code JCR_OAK} can then be asked which of them takes an event.
     *
     * @param context the test's Sling context
     * @return the installed definitions
     * @throws RepositoryException if the repository refuses a descriptor
     * @throws IOException if a descriptor cannot be read
     */
    @NotNull
    public InstalledWorkflows installIn(@NotNull final SlingContextImpl context)
        throws RepositoryException, IOException
    {
        return InstalledWorkflows.install(context, resourceTypes(),
            Collections.unmodifiableSortedMap(this.vocabulary), Collections.unmodifiableSortedMap(this.definitions));
    }

    /**
     * The resource types the module ships beside its workflows, which name each type's supertype. The engine
     * follows them when it matches a definition's target type, as it does in the platform.
     *
     * @return each type's {@code ROOT.json}, by the path it is installed at
     * @throws IOException if the module's content cannot be listed
     */
    private SortedMap<String, Path> resourceTypes() throws IOException
    {
        final Path libs = this.definitionsFolder.resolveSibling(RESOURCE_TYPES);
        if (!Files.isDirectory(libs)) {
            return Collections.emptySortedMap();
        }
        try (Stream<Path> files = Files.walk(libs)) {
            return files.filter(file -> RESOURCE_TYPE_DESCRIPTOR.equals(file.getFileName().toString()))
                .collect(Collectors.toMap(file -> installedPath(libs.relativize(file.getParent())), file -> file,
                    (first, second) -> first, TreeMap::new));
        }
    }

    private static String installedPath(final Path type)
    {
        return StreamSupport.stream(type.spliterator(), false).map(Path::toString)
            .collect(Collectors.joining("/", "/" + RESOURCE_TYPES + "/", ""));
    }

    /**
     * A definition as the repository holds it once installed. An authoritative version keeps its own properties and
     * takes the flow nodes its diagram parses to, in place of any its descriptor declares. A version that sets
     * {@code bpmnAuthoritative} to false stays as its descriptor declares it.
     */
    private static JsonObject withParsedVersions(final JsonObject definition, final Path versions,
        final DiagramParser parser) throws IOException
    {
        final JsonObjectBuilder result = Json.createObjectBuilder();
        for (final Map.Entry<String, JsonValue> entry : definition.entrySet()) {
            if (entry.getValue() instanceof final JsonObject version
                && VERSION.equals(version.getString(PRIMARY_TYPE, null))
                && version.getBoolean(BPMN_AUTHORITATIVE_PROPERTY, true)) {
                final JsonObjectBuilder parsed = Json.createObjectBuilder();
                version.forEach((name, value) -> {
                    if (value.getValueType() != JsonValue.ValueType.OBJECT) {
                        parsed.add(name, value);
                    }
                });
                final Path diagram = versions.resolve(entry.getKey()).resolve(DIAGRAM);
                parser.flowNodes(diagram, entry.getKey()).forEach(parsed::add);
                result.add(entry.getKey(), parsed);
            } else {
                result.add(entry.getKey(), entry.getValue());
            }
        }
        return result.build();
    }

    private JsonObject definition(final String name)
    {
        return Objects.requireNonNull(this.definitions.get(name), () -> "No system workflow called " + name);
    }

    /**
     * Reads one initial content descriptor. Line comments are stripped rather than parsed: the loader's own reader
     * accepts them, and the shipped descriptors use them to say why a node is the way it is.
     *
     * @param file the descriptor
     * @return its content
     * @throws IOException if it cannot be read
     */
    static JsonObject read(final Path file) throws IOException
    {
        final String content = Arrays.stream(Files.readString(file, StandardCharsets.UTF_8).split("\n"))
            .filter(line -> !line.trim().startsWith("//"))
            .collect(Collectors.joining("\n"));
        try (JsonReader reader = Json.createReader(new StringReader(content))) {
            return reader.readObject();
        }
    }

    /**
     * The name a descriptor gives its node: its file name without the extension.
     *
     * @param file the descriptor
     * @return the node name
     */
    static String nameOf(final Path file)
    {
        final String name = file.getFileName().toString().replace("/", "");
        return name.endsWith(JSON_SUFFIX) ? name.substring(0, name.length() - JSON_SUFFIX.length()) : name;
    }

    private static Path definitionsFolderOf(final Class<?> shipper)
    {
        final URL folder = Objects.requireNonNull(shipper.getResource(DEFINITIONS),
            () -> shipper.getName() + "'s module ships no system workflows");
        if (!"file".equals(folder.getProtocol())) {
            // The first match on the class path is another module's jar, so this one has no folder of its own
            throw new IllegalStateException(shipper.getName() + "'s module ships no system workflows");
        }
        try {
            return Path.of(folder.toURI());
        } catch (final URISyntaxException e) {
            throw new IllegalStateException(e);
        }
    }

    private static SortedMap<String, JsonObject> vocabularyOnClasspath() throws IOException
    {
        final SortedMap<String, JsonObject> vocabulary = new TreeMap<>();
        for (final URL location : Collections.list(
            ShippedWorkflows.class.getClassLoader().getResources(VOCABULARY))) {
            vocabulary.putAll(entriesAt(location));
        }
        return vocabulary;
    }

    private static SortedMap<String, JsonObject> entriesAt(final URL location) throws IOException
    {
        final URI folder;
        try {
            folder = location.toURI();
        } catch (final URISyntaxException e) {
            throw new IllegalStateException(e);
        }
        if ("jar".equals(folder.getScheme())) {
            try (FileSystem bundle = FileSystems.newFileSystem(folder, Map.of())) {
                return entriesIn(bundle.getPath(VOCABULARY));
            }
        }
        return entriesIn(Path.of(folder));
    }

    private static SortedMap<String, JsonObject> entriesIn(final Path folder) throws IOException
    {
        final SortedMap<String, JsonObject> entries = descriptorsIn(folder);
        final Path nested = folder.resolve(NESTED_VOCABULARY);
        if (Files.isDirectory(nested)) {
            entries.putAll(descriptorsIn(nested));
        }
        return entries;
    }

    private static SortedMap<String, JsonObject> descriptorsIn(final Path folder) throws IOException
    {
        try (Stream<Path> files = Files.list(folder)) {
            return files.filter(file -> file.getFileName().toString().endsWith(JSON_SUFFIX))
                .collect(Collectors.toMap(ShippedWorkflows::nameOf, ShippedWorkflows::readUnchecked,
                    (first, second) -> first, TreeMap::new));
        } catch (final UncheckedIOException e) {
            throw e.getCause();
        }
    }

    private static JsonObject readUnchecked(final Path file)
    {
        try {
            return read(file);
        } catch (final IOException e) {
            throw new UncheckedIOException(e);
        }
    }
}
