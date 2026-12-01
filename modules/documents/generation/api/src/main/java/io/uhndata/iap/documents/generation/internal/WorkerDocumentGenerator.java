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
package io.uhndata.iap.documents.generation.internal;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.net.http.HttpTimeoutException;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Base64;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

import jakarta.json.Json;
import jakarta.json.JsonException;
import jakarta.json.JsonObject;
import jakarta.json.JsonObjectBuilder;
import jakarta.json.JsonReader;

import org.apache.sling.api.resource.Resource;
import org.osgi.service.component.annotations.Activate;
import org.osgi.service.component.annotations.Component;
import org.osgi.service.component.annotations.Deactivate;
import org.osgi.service.component.annotations.FieldOption;
import org.osgi.service.component.annotations.Modified;
import org.osgi.service.component.annotations.Reference;
import org.osgi.service.component.annotations.ReferenceCardinality;
import org.osgi.service.component.annotations.ReferencePolicy;
import org.osgi.service.metatype.annotations.AttributeDefinition;
import org.osgi.service.metatype.annotations.AttributeType;
import org.osgi.service.metatype.annotations.Designate;
import org.osgi.service.metatype.annotations.ObjectClassDefinition;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import io.uhndata.iap.documents.generation.api.DocumentGenerator;
import io.uhndata.iap.documents.generation.api.GeneratedDocument;
import io.uhndata.iap.documents.generation.api.GenerationResult;
import io.uhndata.iap.documents.generation.api.GenerationResult.Status;
import io.uhndata.iap.documents.generation.spi.TemplateContextProvider;
import io.uhndata.iap.errortracking.api.ErrorContext;
import io.uhndata.iap.errortracking.api.ErrorLogger;

/**
 * The {@link DocumentGenerator} backed by the generation worker: one synchronous {@code POST /generate} per document,
 * carrying the template and its values as JSON, answered with both files.
 *
 * <p>The worker's replies map onto the result's statuses by whose problem they are. A 422 is the template's, a 503
 * or no answer at all may pass on a retry, and anything else needs an administrator, so it is recorded through error
 * tracking as well as returned.</p>
 *
 * @version $Id$
 * @since 0.1.0
 */
@Component(service = DocumentGenerator.class)
@Designate(ocd = WorkerDocumentGenerator.Configuration.class)
public class WorkerDocumentGenerator implements DocumentGenerator
{
    /** Where the worker's token is read from when the configuration sets none. */
    static final String TOKEN_VARIABLE = "IAP_GENERATION_TOKEN";

    /**
     * The template size limit, in bytes. Only read from the environment, never configured here: the worker reads the
     * same variable to size its request limit, and the two must agree.
     */
    static final String MAX_TEMPLATE_BYTES_VARIABLE = "IAP_MAX_TEMPLATE_BYTES";

    static final String DEFAULT_WORKER_URL = "http://localhost:18766";

    /**
     * Above the worker's own worst case, which it bounds however it is run: 10 seconds to fill the template in, and
     * three LibreOffice runs of 10 seconds each.
     */
    static final int DEFAULT_RESPONSE_TIMEOUT = 45;

    private static final Logger LOGGER = LoggerFactory.getLogger(WorkerDocumentGenerator.class);

    private static final int CONNECT_TIMEOUT_SECONDS = 10;

    /**
     * The largest answer read from the worker: both documents, base64-encoded. Far above what a template at the
     * size limit fills in to, and bounding what a worker gone wrong can make this instance hold.
     */
    private static final int MAX_REPLY_BYTES = 128 * 1024 * 1024;

    /** How much of a reply that is not the worker's usual JSON is kept in the message. */
    private static final int ERROR_EXCERPT_LENGTH = 200;

    /**
     * Where the worker is, and how to reach it.
     *
     * @since 0.1.0
     */
    @ObjectClassDefinition(name = "Document generation worker",
        description = "Where IAP sends .docx templates to be filled in and converted to PDF.")
    public @interface Configuration
    {
        /**
         * The worker's base URL.
         *
         * @return a URL without a trailing slash
         */
        @AttributeDefinition(name = "Worker URL",
            description = "The generation worker's address, e.g. http://generation:18766 in Docker Compose.")
        String workerUrl() default DEFAULT_WORKER_URL;

        /**
         * The worker's bearer token.
         *
         * @return a token, or empty to read the environment
         */
        @AttributeDefinition(name = "Worker token", type = AttributeType.PASSWORD,
            description = "The token the worker requires, if it requires one. Leave empty to use the "
                + TOKEN_VARIABLE + " environment variable, or no token if that is unset too.")
        String workerToken() default "";

        /**
         * How long to wait for both documents.
         *
         * @return seconds
         */
        @AttributeDefinition(name = "Response timeout",
            description = "Seconds to wait for a generated document. A one-page letter takes about a second, and "
                + "the worker stops itself after 40: 10 to fill the template in, and 30 for LibreOffice.")
        int responseTimeout() default DEFAULT_RESPONSE_TIMEOUT;
    }

    // Re-read on every use, as a provider can come or go between two generations
    @Reference(cardinality = ReferenceCardinality.MULTIPLE, policy = ReferencePolicy.DYNAMIC,
        fieldOption = FieldOption.REPLACE)
    private volatile List<TemplateContextProvider> providers;

    private final HttpClient client =
        HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(CONNECT_TIMEOUT_SECONDS)).build();

    /** Replaced whole when the configuration changes, so a generation never mixes two of them. */
    private volatile Settings settings;

    /**
     * One configuration, as a generation uses it.
     *
     * @param workerUrl the worker's base URL, without a trailing slash
     * @param endpoint where requests go
     * @param misconfiguration why the URL cannot be used, or {@code null} when it can
     * @param responseTimeoutSeconds how long to wait for both documents
     * @param authorization the {@code Authorization} header to send, or {@code null} when the worker needs none
     * @param maxTemplateBytes the largest template sent
     * @since 0.1.0
     */
    record Settings(String workerUrl, String endpoint, String misconfiguration, int responseTimeoutSeconds,
        String authorization, int maxTemplateBytes)
    {
    }

    /**
     * Read the configuration, falling back to the environment for the token, and the template size limit.
     *
     * @param configuration the component configuration
     */
    @Activate
    @Modified
    protected void activate(final Configuration configuration)
    {
        final String url = configuration.workerUrl() == null ? "" : configuration.workerUrl().trim();
        final String workerUrl = (url.isEmpty() ? DEFAULT_WORKER_URL : url).replaceAll("/+$", "");
        final String endpoint = workerUrl + "/generate";
        // The component stays active when the URL is wrong, so that each generation says so, rather than no
        // generator being offered at all
        final String misconfiguration = misconfiguration(endpoint, url);
        if (misconfiguration != null) {
            LOGGER.error(misconfiguration);
        }
        this.settings = new Settings(workerUrl, endpoint, misconfiguration,
            configuration.responseTimeout() > 0 ? configuration.responseTimeout() : DEFAULT_RESPONSE_TIMEOUT,
            authorization(configuration.workerToken()), maxTemplateBytes(environment(MAX_TEMPLATE_BYTES_VARIABLE)));
    }

    /** Lets the requests under way finish, then ends the client's threads, rather than leaving them to the GC. */
    @Deactivate
    protected void deactivate()
    {
        this.client.shutdown();
    }

    /**
     * What is wrong with the worker URL.
     *
     * @param endpoint where requests would go
     * @param configured the URL as configured, which the message names
     * @return why it cannot be used, or {@code null} when it is an http or https URL naming a host
     */
    private static String misconfiguration(final String endpoint, final String configured)
    {
        try {
            final String scheme = URI.create(endpoint).getScheme();
            if (!"http".equalsIgnoreCase(scheme) && !"https".equalsIgnoreCase(scheme)
                || URI.create(endpoint).getHost() == null) {
                return "The generation worker URL " + configured + " is not an http or https address naming a "
                    + "host, such as " + DEFAULT_WORKER_URL;
            }
            return null;
        } catch (final IllegalArgumentException e) {
            return "The generation worker URL " + configured + " is not a URL: " + e.getMessage();
        }
    }

    /**
     * The header that carries the token, configured or else from the environment.
     *
     * @param configured the configured token, if any
     * @return the header's value, or {@code null} when there is no token
     */
    private String authorization(final String configured)
    {
        final String token = configured == null ? "" : configured.trim();
        final String fromEnvironment = environment(TOKEN_VARIABLE);
        final String used = token.isEmpty() && fromEnvironment != null ? fromEnvironment.trim() : token;
        return used.isEmpty() ? null : "Bearer " + used;
    }

    @Override
    public int getMaxTemplateBytes()
    {
        return this.settings.maxTemplateBytes();
    }

    /**
     * The template size limit the environment sets, or the default.
     *
     * @param configured the variable's value, or {@code null} when it is not set
     * @return a positive size in bytes
     */
    private static int maxTemplateBytes(final String configured)
    {
        final String value = configured == null ? "" : configured.trim();
        if (value.isEmpty()) {
            return DEFAULT_MAX_TEMPLATE_BYTES;
        }
        // Ten digits at most, so that parsing cannot fail and the range check below is all that is left
        if (value.matches("\\d{1,10}")) {
            final long parsed = Long.parseLong(value);
            if (parsed > 0 && parsed <= Integer.MAX_VALUE) {
                return (int) parsed;
            }
        }
        LOGGER.warn("{}={} is not a positive number of bytes; using {}", MAX_TEMPLATE_BYTES_VARIABLE, configured,
            DEFAULT_MAX_TEMPLATE_BYTES);
        ErrorLogger.logProblem("template size limit is not a positive number of bytes",
            ErrorContext.of(WorkerDocumentGenerator.class, "activate")
                .with(MAX_TEMPLATE_BYTES_VARIABLE, configured));
        return DEFAULT_MAX_TEMPLATE_BYTES;
    }

    @Override
    public GenerationResult generate(final Resource template, final Resource target)
    {
        // Read once: a configuration change while this runs applies to the next generation
        final Settings current = this.settings;
        final byte[] content;
        try {
            content = read(template, current.maxTemplateBytes());
        } catch (final IOException e) {
            return failure(template, target, "The template at " + template.getPath() + " could not be read: "
                + describe(e), e);
        }
        final String problem = problem(template, content, current.maxTemplateBytes());
        if (problem != null) {
            return GenerationResult.failed(Status.TEMPLATE_ERROR, problem);
        }
        final JsonObject values;
        try {
            values = values(target);
        } catch (final ValuesException e) {
            return failure(template, target, e.getMessage(), e.getCause());
        }

        // Ask the worker
        return ask(template, target, current, Json.createObjectBuilder()
            .add("template", Base64.getEncoder().encodeToString(content))
            .add("context", values)
            .build()
            .toString());
    }

    /**
     * What is wrong with the template's content before the worker is even asked.
     *
     * @param template the template resource, to name it
     * @param content what {@link #read} found
     * @param limit the largest template sent
     * @return the problem, or {@code null} when there is none
     */
    private static String problem(final Resource template, final byte[] content, final int limit)
    {
        if (content == null) {
            return "The template at " + template.getPath() + " is not a file";
        }
        if (content.length > limit) {
            return "The template at " + template.getPath() + " is over the " + limit + "-byte limit";
        }
        return null;
    }

    private GenerationResult ask(final Resource template, final Resource target, final Settings current,
        final String body)
    {
        if (current.misconfiguration() != null) {
            return failure(template, target, current.misconfiguration());
        }
        final long startedAt = System.nanoTime();
        final HttpResponse<InputStream> response;
        final byte[] reply;
        try {
            response = send(request(current, body));
            // One more than the limit, so that an oversized answer can be told apart without being held whole
            try (InputStream received = response.body()) {
                reply = received.readNBytes(maxReplyBytes() + 1);
            }
        } catch (final HttpTimeoutException e) {
            return unavailable(template, "The generation worker did not answer within "
                + current.responseTimeoutSeconds() + " seconds");
        } catch (final IOException e) {
            return unavailable(template, "The generation worker at " + current.workerUrl() + " could not be "
                + "reached: " + describe(e));
        } catch (final InterruptedException e) {
            Thread.currentThread().interrupt();
            return unavailable(template, "Interrupted while waiting for the generation worker");
        }
        return answer(template, target, response.statusCode(), reply, startedAt);
    }

    /** Map the worker's reply onto a result, by whose problem it is. */
    private GenerationResult answer(final Resource template, final Resource target, final int status,
        final byte[] body, final long startedAt)
    {
        if (body.length > maxReplyBytes()) {
            return failure(template, target, "The generation worker's answer is over the " + maxReplyBytes()
                + "-byte limit");
        }
        return switch (status) {
            case 200 -> documents(template, target, body, startedAt);
            case 422 -> GenerationResult.failed(Status.TEMPLATE_ERROR, error(body));
            case 503 -> unavailable(template, "The generation worker is unavailable: " + error(body));
            default -> failure(template, target, "The generation worker answered HTTP " + status + ": " + error(body));
        };
    }

    /**
     * Actually send the request. Overridable so that a test can stand in for the worker.
     *
     * @param request the request to send
     * @return the raw response, its body still to be read
     * @throws IOException if the worker could not be reached, or did not answer in time
     * @throws InterruptedException if the calling thread was interrupted while waiting for the response
     */
    protected HttpResponse<InputStream> send(final HttpRequest request) throws IOException, InterruptedException
    {
        return this.client.send(request, HttpResponse.BodyHandlers.ofInputStream());
    }

    /**
     * The largest answer read from the worker. Overridable so that a test need not produce one that large.
     *
     * @return a size in bytes
     */
    protected int maxReplyBytes()
    {
        return MAX_REPLY_BYTES;
    }

    /**
     * Read an environment variable. Overridable so that tests can supply one without controlling the real
     * environment.
     *
     * @param name the variable to read
     * @return the value, or {@code null} when not set
     */
    protected String environment(final String name)
    {
        return System.getenv(name);
    }

    private static HttpRequest request(final Settings current, final String body)
    {
        final HttpRequest.Builder request = HttpRequest.newBuilder(URI.create(current.endpoint()))
            .timeout(Duration.ofSeconds(current.responseTimeoutSeconds()))
            .header("Content-Type", "application/json")
            .POST(HttpRequest.BodyPublishers.ofString(body, StandardCharsets.UTF_8));
        if (current.authorization() != null) {
            request.header("Authorization", current.authorization());
        }
        return request.build();
    }

    /**
     * The template's bytes, reading one more than the limit so that an oversized one can be told apart.
     *
     * @param template the template resource
     * @param limit the largest template sent
     * @return the bytes read, or {@code null} when the resource has no file content
     * @throws IOException if the content cannot be read
     */
    private static byte[] read(final Resource template, final int limit) throws IOException
    {
        try (InputStream content = template.adaptTo(InputStream.class)) {
            // Long arithmetic: a limit of Integer.MAX_VALUE plus one would wrap negative
            return content == null ? null : content.readNBytes((int) Math.min(limit + 1L, Integer.MAX_VALUE));
        }
    }

    /**
     * Every provider's value for the target, each under its own name.
     *
     * @param target what the document is about
     * @return the values, as the worker's {@code context}
     * @throws ValuesException when a provider fails, or supplies something a template cannot hold
     */
    private JsonObject values(final Resource target) throws ValuesException
    {
        final JsonObjectBuilder values = Json.createObjectBuilder();
        final List<TemplateContextProvider> current = this.providers;
        if (current == null) {
            return values.build();
        }

        // Gather each name once; the first provider to claim one keeps it
        final Set<String> names = new HashSet<>();
        for (final TemplateContextProvider provider : current) {
            final String name = provider.getName();
            if (!names.add(name)) {
                LOGGER.warn("Ignoring {}: another template value provider already supplies \"{}\"",
                    provider.getClass().getName(), name);
                ErrorLogger.logProblem("two template value providers supply the same name",
                    ErrorContext.of(WorkerDocumentGenerator.class, "generate")
                        .about(target)
                        .with("name", name)
                        .with("ignored", provider.getClass().getName()));
                continue;
            }
            try {
                final Object value = provider.getValue(target);
                if (value != null) {
                    values.add(name, TemplateValues.toJson(value, name));
                }
            } catch (final RuntimeException e) {
                throw new ValuesException("The \"" + name + "\" template values could not be gathered: "
                    + describe(e), e);
            }
        }
        return values.build();
    }

    private GenerationResult documents(final Resource template, final Resource target, final byte[] body,
        final long startedAt)
    {
        final GeneratedDocument document;
        final int pdfBytes;
        try (JsonReader reader = Json.createReader(new ByteArrayInputStream(body))) {
            final JsonObject reply = reader.readObject();
            final String docx = reply.getString("docx", null);
            final String pdf = reply.getString("pdf", null);
            if (docx == null || pdf == null) {
                return failure(template, target, "The generation worker's answer is missing a document");
            }
            final byte[] decodedPdf = Base64.getDecoder().decode(pdf);
            pdfBytes = decodedPdf.length;
            document = new GeneratedDocument(Base64.getDecoder().decode(docx), decodedPdf);
        } catch (final JsonException | ClassCastException | IllegalArgumentException e) {
            // Not JSON, or a document that is not base64
            return failure(template, target, "The generation worker's answer could not be read: " + describe(e), e);
        }
        LOGGER.info("Generated a document for {} from {}: pdfBytes={} inMs={}", target.getPath(),
            template.getPath(), pdfBytes, (System.nanoTime() - startedAt) / 1_000_000L);
        return GenerationResult.generated(document);
    }

    private GenerationResult unavailable(final Resource template, final String message)
    {
        LOGGER.warn("Generation from {} is unavailable: {}", template.getPath(), message);
        return GenerationResult.failed(Status.UNAVAILABLE, message);
    }

    private static GenerationResult failure(final Resource template, final Resource target, final String message)
    {
        return failure(template, target, message, null);
    }

    /**
     * Log a failure an administrator has to look at, and return it. It is recorded where administrators look by
     * whoever reports it, the workflow step that asked, along with its cause.
     */
    private static GenerationResult failure(final Resource template, final Resource target, final String message,
        final Throwable cause)
    {
        LOGGER.error("Generation from {} for {} failed: {}", template.getPath(), target.getPath(), message, cause);
        return GenerationResult.failed(Status.FAILED, message, cause);
    }

    /**
     * The worker's own error message, falling back to an excerpt of the raw body when it is not the usual
     * {@code {"error": "..."}}. A 500 also carries the reference its details are logged under in the worker.
     *
     * @param body the response body
     * @return a message
     */
    private static String error(final byte[] body)
    {
        try (JsonReader reader = Json.createReader(new ByteArrayInputStream(body))) {
            final JsonObject reply = reader.readObject();
            final String error = reply.getString("error", null);
            if (error != null) {
                final String reference = reply.getString("reference", null);
                return reference == null ? error : error + " (worker log reference " + reference + ")";
            }
        } catch (final JsonException | ClassCastException e) {
            // Not JSON, fall through to the raw excerpt
        }
        final String start = excerpt(body);
        return start.isBlank() ? "(empty response)" : start;
    }

    /**
     * The start of a reply that is not the worker's JSON, decoded no further than it is shown.
     *
     * @param body the response body
     * @return its first {@link #ERROR_EXCERPT_LENGTH} bytes, as text, marked when there were more; a character cut
     *         in two at the end shows as a replacement character
     */
    private static String excerpt(final byte[] body)
    {
        final int shown = Math.min(body.length, ERROR_EXCERPT_LENGTH);
        final String start = StandardCharsets.UTF_8.decode(ByteBuffer.wrap(body, 0, shown)).toString();
        return body.length > shown ? start + "…" : start;
    }

    /**
     * What went wrong. A connection that never opened comes as an exception with no message at all.
     *
     * @param failure what was thrown
     * @return the message, or the exception type when there is none
     */
    private static String describe(final Exception failure)
    {
        return failure.getMessage() == null ? failure.getClass().getSimpleName() : failure.getMessage();
    }

    /**
     * A provider failed, or supplied a value no template can hold.
     *
     * @version $Id$
     * @since 0.1.0
     */
    private static final class ValuesException extends Exception
    {
        private static final long serialVersionUID = 1L;

        ValuesException(final String message, final Throwable cause)
        {
            super(message, cause);
        }
    }
}
