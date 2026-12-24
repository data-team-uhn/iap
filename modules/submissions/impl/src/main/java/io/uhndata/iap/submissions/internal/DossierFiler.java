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

import io.uhndata.iap.schemas.models.DossierCreation;
import io.uhndata.iap.schemas.models.DossierType;
import io.uhndata.iap.submissions.models.Dossier;
import io.uhndata.iap.submissions.models.DossiersHomepage;
import io.uhndata.iap.submissions.models.Submission;
import io.uhndata.iap.utils.PrefixTree;
import io.uhndata.iap.utils.ReferenceUtils;
import io.uhndata.iap.utils.VersioningUtils;
import io.uhndata.iap.workflows.spi.WorkflowTaskContext;

/**
 * Files submissions in dossiers. A submission is in at most one dossier, and its follow-ups join it there. A new
 * dossier is named by a UUID, filed in the {@link PrefixTree prefix tree} of {@code /Dossiers}, and takes the dossier
 * type its first submission's schema version names. That type's {@link DossierCreation creation} says whether it is
 * opened with the submission or with its first follow-up.
 *
 * @version $Id$
 * @since 0.1.0
 */
@Component(service = DossierFiler.class)
public class DossierFiler
{
    /** The {@code REFERENCE} property of a submission naming its dossier. */
    private static final String DOSSIER_PROPERTY = "dossier";

    /** The {@code REFERENCE} property of a dossier naming its type. */
    private static final String TYPE_PROPERTY = "dossierType";

    /** The property naming the person a dossier was opened for. */
    private static final String CREATED_BY_PROPERTY = "createdBy";

    /** The node type of the prefix tree's buckets. */
    private static final String BUCKET_TYPE = "sling:Folder";

    /**
     * Files a new submission in a dossier of its own, when the dossier type its schema version names opens one with
     * the submission. A submission whose dossier type waits for a follow-up, or whose version names none, stays out of
     * any dossier. One that already names a dossier keeps it.
     *
     * @param context the step filing it; a dossier it opens is named in that step's history as {@code opened}
     * @param submission the submission just raised, read through the session that is writing
     * @throws PersistenceException when the dossier cannot be opened or the submission cannot name it
     */
    public void fileNewSubmission(final WorkflowTaskContext context, final Resource submission)
        throws PersistenceException
    {
        if (opensWithItsCreation(asSubmission(submission))) {
            dossierOf(context, submission);
        }
    }

    /**
     * Files a follow-up in the dossier of the submission it follows. That submission gets a dossier with its first
     * follow-up when its schema version names a dossier type. When it names none, the follow-up is filed as a new
     * submission, by the dossier type of its own version.
     *
     * @param context the step filing it; a dossier it opens is named in that step's history as {@code opened}
     * @param followUp the follow-up just raised
     * @param original the submission it follows, read through the session that is writing
     * @throws PersistenceException when the dossier cannot be opened or a submission cannot name it
     */
    public void fileFollowUp(final WorkflowTaskContext context, final Resource followUp, final Resource original)
        throws PersistenceException
    {
        final Resource dossier = dossierOf(context, original);
        if (dossier == null) {
            this.fileNewSubmission(context, followUp);
        } else {
            ReferenceUtils.setReference(followUp, DOSSIER_PROPERTY, dossier);
        }
    }

    /**
     * Whether a submission gets its dossier when it is created.
     *
     * @param submission the submission
     * @return {@code true} when its schema version names a dossier type that opens one with the submission
     */
    private static boolean opensWithItsCreation(final Submission submission)
    {
        final DossierType type = dossierTypeOf(submission);
        return type != null && type.getCreation().opensWithTheSubmission();
    }

    /**
     * The dossier a submission belongs to: the one it names, or else one newly opened of the type its schema version
     * names.
     *
     * @param context the step filing it
     * @param submission the submission
     * @return the dossier's resource; {@code null} when the submission names none and its schema version names no
     *         dossier type
     * @throws PersistenceException when a new dossier cannot be written
     */
    private static Resource dossierOf(final WorkflowTaskContext context, final Resource submission)
        throws PersistenceException
    {
        final Submission model = asSubmission(submission);
        final Dossier named = model.getDossier();
        if (named != null) {
            return submission.getResourceResolver().getResource(named.getPath());
        }
        final DossierType type = dossierTypeOf(model);
        return type == null ? null : open(context, submission, type);
    }

    /**
     * The dossier type a submission's schema version names.
     *
     * @param submission the submission
     * @return the dossier type; {@code null} when its version names none
     */
    private static DossierType dossierTypeOf(final Submission submission)
    {
        return submission.getSchemaVersion().getDossierType();
    }

    /**
     * Adapts a resource to the submission it must be.
     *
     * @param submission the submission's resource
     * @return its model
     */
    private static Submission asSubmission(final Resource submission)
    {
        return Objects.requireNonNull(submission.adaptTo(Submission.class), "Only a submission belongs in a dossier");
    }

    /**
     * Opens a dossier of a type for a submission, and files the submission in it.
     *
     * @param context the step opening it, whose actor it is opened for
     * @param submission the submission, checked out to name the dossier
     * @param type the dossier's type
     * @return the new dossier, not yet committed
     * @throws PersistenceException when it cannot be written
     */
    private static Resource open(final WorkflowTaskContext context, final Resource submission, final DossierType type)
        throws PersistenceException
    {
        final ResourceResolver resolver = submission.getResourceResolver();
        final Resource homepage = Objects.requireNonNull(resolver.getResource(DossiersHomepage.HOMEPAGE_PATH),
            "The submissions module's repoinit creates /Dossiers");
        final String name = UUID.randomUUID().toString();
        final Resource dossier = resolver.create(PrefixTree.pendingBucketFor(homepage, name, BUCKET_TYPE), name,
            Map.of("jcr:primaryType", "sub:Dossier", CREATED_BY_PROPERTY, context.getActor()));
        ReferenceUtils.setReference(dossier, TYPE_PROPERTY, Objects.requireNonNull(
            resolver.getResource(type.getPath()), "A dossier type is readable wherever it is named"));
        VersioningUtils.checkOut(submission);
        ReferenceUtils.setReference(submission, DOSSIER_PROPERTY, dossier);
        context.recordRole(dossier, "opened");
        return dossier;
    }
}
