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
package io.uhndata.iap.submissions.internal.handlers;

import java.util.Objects;

import org.apache.sling.api.resource.ModifiableValueMap;
import org.apache.sling.api.resource.PersistenceException;
import org.apache.sling.api.resource.Resource;
import org.osgi.service.component.annotations.Activate;
import org.osgi.service.component.annotations.Component;
import org.osgi.service.component.annotations.Reference;

import io.uhndata.iap.links.models.InternalLink;
import io.uhndata.iap.links.models.Linkable;
import io.uhndata.iap.schemas.models.Schema;
import io.uhndata.iap.schemas.models.SchemaVersion;
import io.uhndata.iap.submissions.internal.DossierFiler;
import io.uhndata.iap.submissions.internal.SubmissionRaiser;
import io.uhndata.iap.submissions.models.Submission;
import io.uhndata.iap.submissions.models.SubmissionsHomepage;
import io.uhndata.iap.utils.ReferenceUtils;
import io.uhndata.iap.workflows.api.InvalidPayloadException;
import io.uhndata.iap.workflows.api.WorkflowException;
import io.uhndata.iap.workflows.api.WorkflowResult;
import io.uhndata.iap.workflows.spi.Payloads;
import io.uhndata.iap.workflows.spi.ServiceTaskHandler;
import io.uhndata.iap.workflows.spi.WorkflowTaskContext;

/**
 * The service task that starts a follow-up of the submission it targets. The event's {@code kind} is the label of a
 * {@code followUp} link on the submission's schema version. The follow-up is raised against the active version of
 * the schema that link points at. It follows the submission and records the kind. {@link DossierFiler} files it in
 * the submission's dossier. Its title is the event's {@code title}, or else the submission's.
 *
 * @version $Id$
 * @since 0.1.0
 */
@Component(service = ServiceTaskHandler.class)
public class StartFollowUpHandler implements ServiceTaskHandler
{
    /** The name activities use to point at this handler. */
    public static final String HANDLER_NAME = "startFollowUp";

    /** The link type a schema version declares each kind of follow-up with. */
    private static final String FOLLOW_UP_LINK_TYPE = "followUp";

    /** The payload entry naming the kind of follow-up. */
    private static final String KIND_PARAMETER = "kind";

    /** The payload entry holding the follow-up's title. */
    private static final String TITLE_PARAMETER = "title";

    /** The {@code REFERENCE} property naming the submission followed up. */
    private static final String FOLLOWS_PROPERTY = "follows";

    /** The property recording the kind of follow-up. */
    private static final String KIND_PROPERTY = "followUpKind";

    private final SubmissionRaiser raiser;

    private final DossierFiler filer;

    /**
     * Builds the handler.
     *
     * @param raiser raises the follow-up
     * @param filer files it in the original's dossier
     */
    @Activate
    public StartFollowUpHandler(@Reference final SubmissionRaiser raiser, @Reference final DossierFiler filer)
    {
        this.raiser = raiser;
        this.filer = filer;
    }

    @Override
    public String getName()
    {
        return HANDLER_NAME;
    }

    @Override
    public void execute(final WorkflowTaskContext context) throws WorkflowException, PersistenceException
    {
        final Resource original = context.getTarget();
        final Submission model = Objects.requireNonNull(original.adaptTo(Submission.class),
            "Only a submission is followed up");
        final String kind = Payloads.requireText(context.getEvent(), KIND_PARAMETER,
            "A kind of follow-up is required");
        final Resource followUp = this.raise(context, model, kind);
        follow(followUp, original, kind);
        this.filer.fileFollowUp(context, followUp, original);
        context.setVariable(WorkflowResult.CREATED_PATH_VARIABLE, followUp.getPath());
        context.recordRole(followUp, "raised");
    }

    /**
     * Raises the follow-up against the active version of the schema its kind names, titled as the event says, or
     * after the original. It is untitled when neither has a title.
     *
     * @param context the executing task's context
     * @param original the submission followed up
     * @param kind the kind of follow-up
     * @return the follow-up, not yet committed
     * @throws InvalidPayloadException when the kind names no schema with an active version
     * @throws PersistenceException when it cannot be written
     */
    private Resource raise(final WorkflowTaskContext context, final Submission original, final String kind)
        throws InvalidPayloadException, PersistenceException
    {
        final Resource homepage = Objects.requireNonNull(
            context.getResourceResolver().getResource(SubmissionsHomepage.HOMEPAGE_PATH),
            "The submissions module's repoinit creates /Submissions");
        final String given = Payloads.text(context.getEvent(), TITLE_PARAMETER);
        final String title = given == null ? original.getTitle() : given;
        final String version = activeVersionOf(followUpSchema(original, kind));
        return this.raiser.raise(homepage, title, version);
    }

    /**
     * Records what the follow-up follows, and its kind.
     *
     * @param followUp the follow-up just raised
     * @param original the submission it follows
     * @param kind the kind of follow-up
     * @throws PersistenceException when it cannot be written
     */
    private static void follow(final Resource followUp, final Resource original, final String kind)
        throws PersistenceException
    {
        ReferenceUtils.setReference(followUp, FOLLOWS_PROPERTY, original);
        Objects.requireNonNull(followUp.adaptTo(ModifiableValueMap.class), "A new submission is writable")
            .put(KIND_PROPERTY, kind);
    }

    /**
     * The schema a follow-up of this kind is raised against: the one the submission's schema version links to with
     * a {@code followUp} link labeled with the kind.
     *
     * @param original the submission followed up
     * @param kind the kind of follow-up
     * @return the follow-up's schema
     * @throws InvalidPayloadException when the version offers no follow-up of this kind
     */
    private static Schema followUpSchema(final Submission original, final String kind)
        throws InvalidPayloadException
    {
        final SchemaVersion version = original.getSchemaVersion();
        return Objects.requireNonNull(version.as(Linkable.class), "Any content holds links")
            .getLinks(FOLLOW_UP_LINK_TYPE).stream()
            .filter(link -> kind.equals(link.getLabel()))
            // The link type is internal, so each of its links points at content in the repository
            .map(InternalLink.class::cast)
            .map(InternalLink::getDestination)
            .filter(Objects::nonNull)
            .filter(destination -> destination.isOfType(Schema.RESOURCE_TYPE))
            .map(destination -> Objects.requireNonNull(destination.as(Schema.class),
                "A schema adapts to its model"))
            .findFirst()
            .orElseThrow(() -> new InvalidPayloadException("This submission offers no follow-up of the kind " + kind));
    }

    /**
     * The path of a schema's active version.
     *
     * @param schema the follow-up's schema
     * @return the path of its active version
     * @throws InvalidPayloadException when none of its versions is active
     */
    private static String activeVersionOf(final Schema schema) throws InvalidPayloadException
    {
        final SchemaVersion active = schema.getActiveVersion();
        if (active == null) {
            throw new InvalidPayloadException("No version of " + schema.getPath() + " takes new submissions");
        }
        return active.getPath();
    }
}
