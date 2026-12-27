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
package io.uhndata.iap.submissions.internal.parts;

import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

import javax.jcr.RepositoryException;

import org.apache.sling.api.resource.PersistenceException;
import org.apache.sling.api.resource.Resource;
import org.apache.sling.testing.mock.sling.junit5.SlingContext;
import org.mockito.Mockito;

import io.uhndata.iap.conditions.api.ConditionEvaluator;
import io.uhndata.iap.content.models.Content;
import io.uhndata.iap.errortracking.api.ErrorLogger;
import io.uhndata.iap.errortracking.api.ErrorLoggerService;
import io.uhndata.iap.submissions.internal.DossierFixture;
import io.uhndata.iap.submissions.internal.SubmissionRaiser;
import io.uhndata.iap.submissions.models.Submission;
import io.uhndata.iap.submissions.spi.PartCarrier;
import io.uhndata.iap.submissions.spi.PartLink;
import io.uhndata.iap.workflows.api.InvalidPayloadException;

/**
 * A study and an amendment that follows it, each filed against a schema of its own. It serves the tests of the
 * carriers, which add the parts they carry to both schemas. The context must be backed by Oak.
 *
 * @version $Id$
 * @since 0.1.0
 */
final class CarryOverFixture
{
    /** The schema version the study is filed against. */
    static final String STUDY = DossierFixture.STUDY_VERSION;

    /** The schema version the amendment is filed against. */
    static final String AMENDMENT = "/Schemas/amendment/v1";

    private final SlingContext context;

    private final DossierFixture dossiers;

    private final ErrorLoggerService problems = Mockito.mock(ErrorLoggerService.class);

    /** The paths of the schema parts whose condition does not hold; every other part applies. */
    private final Set<String> hidden = new HashSet<>();

    private final Resource original;

    private final Resource followUp;

    private CarryOverFixture(final SlingContext context)
        throws PersistenceException, RepositoryException, InvalidPayloadException
    {
        this.context = context;
        this.dossiers = DossierFixture.installIn(context);
        this.dossiers.schemaVersion(AMENDMENT);
        final SubmissionRaiser raiser = new SubmissionRaiser();
        final Resource homepage = this.dossiers.resource(DossierFixture.SUBMISSIONS);
        this.original = raiser.raise(homepage, "Caffeine and code quality", STUDY);
        this.followUp = raiser.raise(homepage, "Caffeine and code quality, amended", AMENDMENT);
        context.resourceResolver().commit();
    }

    /**
     * Creates the two schemas and the two submissions, and starts recording problems until {@link #uninstall}.
     *
     * @param context the test's context
     * @return the fixture
     * @throws PersistenceException when the content cannot be saved
     * @throws RepositoryException when a node cannot be made referenceable
     * @throws InvalidPayloadException when a submission is refused
     */
    static CarryOverFixture installIn(final SlingContext context)
        throws PersistenceException, RepositoryException, InvalidPayloadException
    {
        final CarryOverFixture fixture = new CarryOverFixture(context);
        final ConditionEvaluator conditions = Mockito.mock(ConditionEvaluator.class);
        Mockito.when(conditions.applies(Mockito.any(), Mockito.any()))
            .thenAnswer(call -> !fixture.hidden.contains(((Content) call.getArgument(0)).getPath()));
        context.registerService(ConditionEvaluator.class, conditions);
        ErrorLogger.setService(fixture.problems);
        return fixture;
    }

    /** Stops recording problems. */
    void uninstall()
    {
        ErrorLogger.unsetService(this.problems);
    }

    /**
     * Adds a part to a schema version.
     *
     * @param path where to create it
     * @param type its resource type
     * @param superType the resource type it extends
     * @throws PersistenceException when it cannot be saved
     * @throws RepositoryException when it cannot be made referenceable
     */
    void addPart(final String path, final String type, final String superType)
        throws PersistenceException, RepositoryException
    {
        this.dossiers.referenceable(path, Map.of(DossierFixture.TYPE, type, "sling:resourceSuperType", superType));
    }

    /**
     * Makes a schema part stop applying.
     *
     * @param path the part's path
     */
    void hide(final String path)
    {
        this.hidden.add(path);
    }

    /**
     * The study.
     *
     * @return its resource
     */
    Resource original()
    {
        return this.original;
    }

    /**
     * The amendment.
     *
     * @return its resource
     */
    Resource followUp()
    {
        return this.followUp;
    }

    /**
     * Reads a resource through the test's session.
     *
     * @param path its path
     * @return the resource, or {@code null} if there is none
     */
    Resource resource(final String path)
    {
        return this.dossiers.resource(path);
    }

    /**
     * A link between a part of each schema version.
     *
     * @param part the path of the amendment's part, below its schema version
     * @param source the path of the study's part, below its schema version
     * @return the link
     */
    PartLink link(final String part, final String source)
    {
        return new PartLink(this.resource(AMENDMENT + part).adaptTo(Content.class),
            this.resource(STUDY + source).adaptTo(Content.class));
    }

    /**
     * Has a carrier carry the study's parts over to the amendment, and saves the result.
     *
     * @param carrier the carrier
     * @param links the links it is given
     * @throws PersistenceException when a part cannot be written
     */
    void carryOver(final PartCarrier carrier, final PartLink... links) throws PersistenceException
    {
        carrier.carryOver(this.followUp, this.original.adaptTo(Submission.class), List.of(links));
        this.context.resourceResolver().commit();
    }

    /**
     * Checks that a problem was recorded about a part of the amendment's schema.
     *
     * @param part the part's path
     */
    void assertProblemRecordedAbout(final String part)
    {
        Mockito.verify(this.problems).logProblem(Mockito.anyString(),
            Mockito.argThat(logged -> logged != null && part.equals(logged.getSubject())));
    }

    /** Checks that no problem was recorded. */
    void assertNoProblemRecorded()
    {
        Mockito.verifyNoInteractions(this.problems);
    }
}
