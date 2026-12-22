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
package io.uhndata.iap.submissions.internal;

import java.util.Map;
import java.util.Objects;
import java.util.UUID;

import org.apache.sling.api.resource.PersistenceException;
import org.apache.sling.api.resource.Resource;
import org.apache.sling.api.resource.ResourceResolver;
import org.osgi.service.component.annotations.Component;

import io.uhndata.iap.schemas.models.Schema;
import io.uhndata.iap.schemas.models.SchemaVersion;
import io.uhndata.iap.submissions.models.Submission;
import io.uhndata.iap.tags.models.Taggable;
import io.uhndata.iap.utils.PrefixTree;
import io.uhndata.iap.utils.ReferenceUtils;
import io.uhndata.iap.workflows.api.InvalidPayloadException;

/**
 * Raises new submissions: a draft filed under a homepage, against a schema version that takes new submissions. The
 * submission is named by a UUID and filed in the homepage's {@link PrefixTree prefix tree}. It references the schema
 * version and the schema that version belongs to.
 *
 * @version $Id$
 * @since 0.1.0
 */
@Component(service = SubmissionRaiser.class)
public class SubmissionRaiser
{
    /** The submission's title property. */
    private static final String TITLE_PROPERTY = "title";

    /** The {@code REFERENCE} property holding the schema version. */
    private static final String SCHEMA_VERSION_PROPERTY = "schemaVersion";

    /** The {@code REFERENCE} property holding the schema that version belongs to. */
    private static final String SCHEMA_PROPERTY = "schema";

    /** The lifecycle tag of a closed schema, which its versions inherit. */
    private static final String RETIRED_TAG = "retired";

    /** The node type of the prefix tree's buckets, which hold no data of their own. */
    private static final String BUCKET_TYPE = "sling:Folder";

    /**
     * Raises a draft submission.
     *
     * @param homepage where the submission is filed
     * @param title the submission's title
     * @param versionPath the path of the schema version it answers
     * @return the submission just created, not yet committed
     * @throws InvalidPayloadException when the path does not lead to a schema version taking new submissions
     * @throws PersistenceException when it cannot be written
     */
    public Resource raise(final Resource homepage, final String title, final String versionPath)
        throws InvalidPayloadException, PersistenceException
    {
        final ResourceResolver resolver = homepage.getResourceResolver();
        final OpenVersion version = requireOpen(resolver, versionPath);
        // A UUID spreads the prefix tree evenly, and leaves the title a label rather than an identity
        final String name = UUID.randomUUID().toString();
        final Resource submission = resolver.create(
            PrefixTree.pendingBucketFor(homepage, name, BUCKET_TYPE), name,
            Map.of("jcr:primaryType", "sub:Submission", TITLE_PROPERTY, title));
        ReferenceUtils.setReference(submission, SCHEMA_VERSION_PROPERTY, version.version());
        ReferenceUtils.setReference(submission, SCHEMA_PROPERTY, version.schema());
        // Every resource adapts to Taggable once the tags bundle is active, and it starts before this one
        Objects.requireNonNull(submission.adaptTo(Taggable.class), "A submission is taggable")
            .tag(Submission.DRAFT_TAG);
        return submission;
    }

    /**
     * Resolves and vets a schema version. It must exist, be a schema version, carry the {@code active} lifecycle
     * tag, and belong to a schema that is not {@code retired}. A retired schema closes all of its versions, which
     * inherit the tag and do not carry it. This is where a closed version is refused new submissions.
     *
     * @param resolver the resolver to read it through
     * @param path the path of the schema version
     * @return the schema version, and the schema it belongs to
     * @throws InvalidPayloadException when the path does not lead to an open schema version
     */
    private static OpenVersion requireOpen(final ResourceResolver resolver, final String path)
        throws InvalidPayloadException
    {
        final Resource resource = resolver.getResource(path);
        if (resource == null || !resource.isResourceType(SchemaVersion.RESOURCE_TYPE)) {
            throw new InvalidPayloadException("There is no schema version at " + path);
        }
        final SchemaVersion version = Objects.requireNonNull(resource.adaptTo(SchemaVersion.class),
            "A sch:SchemaVersion resource failed to adapt to its model");
        final Schema schema = version.getSchema();
        if (schema == null || !isOpen(version, schema)) {
            throw new InvalidPayloadException(
                "The schema version at " + path + " is not accepting new submissions");
        }
        return new OpenVersion(resource, Objects.requireNonNull(resolver.getResource(schema.getPath()),
            "A schema is readable wherever its version is"));
    }

    /**
     * Whether a schema version takes new submissions: it carries {@code active}, and its schema is not
     * {@code retired}.
     *
     * @param version the schema version
     * @param schema the schema it belongs to
     * @return {@code true} if a submission may be raised against it
     */
    private static boolean isOpen(final SchemaVersion version, final Schema schema)
    {
        final Taggable schemaTags = schema.as(Taggable.class);
        return version.isActive() && schemaTags != null && !schemaTags.hasOwnTag(RETIRED_TAG);
    }

    /**
     * A schema version that takes new submissions, and the schema it belongs to.
     *
     * @param version the schema version
     * @param schema the schema it belongs to
     * @version $Id$
     * @since 0.1.0
     */
    private record OpenVersion(Resource version, Resource schema)
    {
    }
}
