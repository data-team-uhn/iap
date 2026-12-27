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

import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.util.List;

import javax.jcr.Node;
import javax.jcr.Session;

import org.apache.sling.api.resource.ModifiableValueMap;
import org.apache.sling.api.resource.PersistenceException;
import org.apache.sling.api.resource.Resource;
import org.apache.sling.testing.mock.sling.ResourceResolverType;
import org.apache.sling.testing.mock.sling.junit5.SlingContext;
import org.apache.sling.testing.mock.sling.junit5.SlingContextExtension;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;

import io.uhndata.iap.schemas.models.DocumentRequirement;
import io.uhndata.iap.schemas.models.FormRequirement;
import io.uhndata.iap.schemas.models.Requirement;
import io.uhndata.iap.submissions.models.Document;
import io.uhndata.iap.submissions.models.DocumentVersion;
import io.uhndata.iap.submissions.models.File;
import io.uhndata.iap.submissions.models.Submission;
import io.uhndata.iap.submissions.spi.PartLink;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Unit tests for {@link DocumentCarrier}: which files a follow-up starts with, and which links it refuses to follow.
 * The context is backed by Oak, since a mock repository cannot say whether the submission is checked out.
 *
 * @version $Id$
 * @since 0.1.0
 */
@ExtendWith(SlingContextExtension.class)
class DocumentCarrierTest
{
    private static final String STUDY = CarryOverFixture.STUDY;

    private static final String AMENDMENT = CarryOverFixture.AMENDMENT;

    private static final String PROTOCOL = "/protocol";

    private static final String CONSENT = "/consent";

    private static final String FORM = "/details";

    private static final String PDF = "application/pdf";

    private final SlingContext context = new SlingContext(ResourceResolverType.JCR_OAK);

    private final DocumentWriter writer = new DocumentWriter();

    private CarryOverFixture fixture;

    private DocumentCarrier carrier;

    private Resource original;

    private Resource followUp;

    @BeforeEach
    void setUp() throws Exception
    {
        this.fixture = CarryOverFixture.installIn(this.context);
        this.original = this.fixture.original();
        this.followUp = this.fixture.followUp();
        this.context.addModelsForClasses(Requirement.class, DocumentRequirement.class, FormRequirement.class,
            Document.class, DocumentVersion.class, File.class);
        this.context.registerService(DocumentWriter.class, this.writer);
        this.carrier = this.context.registerInjectActivateService(DocumentCarrier.class);
        for (final String version : List.of(STUDY, AMENDMENT)) {
            this.requirement(version + PROTOCOL, DocumentRequirement.RESOURCE_TYPE);
            this.requirement(version + CONSENT, DocumentRequirement.RESOURCE_TYPE);
            this.requirement(version + FORM, FormRequirement.RESOURCE_TYPE);
        }
    }

    @AfterEach
    void stopRecordingProblems()
    {
        this.fixture.uninstall();
    }

    @Test
    void carriesTheNewestVersionOfALinkedDocument() throws Exception
    {
        this.attach(this.original, STUDY + PROTOCOL, "draft.pdf");
        this.attach(this.original, STUDY + PROTOCOL, "final.pdf");

        this.carryOver(this.fixture.link(PROTOCOL, PROTOCOL));

        final Document carried = this.onlyDocument();
        assertTrue(carried.isFulfilling(this.documentRequirement(AMENDMENT + PROTOCOL)));
        assertEquals("final.pdf", carried.getTitle());
        assertEquals(List.of("the content of final.pdf"), this.contentsOf(carried));
        assertEquals(PDF, carried.getCurrentVersion().getFile().getUploadedFile().getChild("jcr:content")
            .getValueMap().get("jcr:mimeType", String.class));
    }

    @Test
    void leavesWhatParsingMadeOfTheFileBehind() throws Exception
    {
        this.attach(this.original, STUDY + PROTOCOL, "final.pdf");
        final File parsed = this.original.adaptTo(Submission.class).getDocuments().get(0).getCurrentVersion().getFile();
        this.context.resourceResolver().getResource(parsed.getPath())
            .adaptTo(ModifiableValueMap.class).put("parseStatus", "active");

        this.carryOver(this.fixture.link(PROTOCOL, PROTOCOL));

        assertNull(this.onlyDocument().getCurrentVersion().getFile().getParseStatus());
    }

    @Test
    void carriesADocumentToARequirementThatDoesNotApplyYet() throws Exception
    {
        this.fixture.hide(AMENDMENT + PROTOCOL);
        this.attach(this.original, STUDY + PROTOCOL, "final.pdf");

        this.carryOver(this.fixture.link(PROTOCOL, PROTOCOL));

        assertEquals(List.of("the content of final.pdf"), this.contentsOf(this.onlyDocument()));
    }

    @Test
    void carriesNothingFromARequirementTheOriginalIsNotAsked() throws Exception
    {
        this.attach(this.original, STUDY + PROTOCOL, "final.pdf");
        this.fixture.hide(STUDY + PROTOCOL);

        this.carryOver(this.fixture.link(PROTOCOL, PROTOCOL));

        assertEquals(List.of(), this.documentsOf(this.followUp));
    }

    @Test
    void carriesNothingWhereTheOriginalHasNoFile() throws Exception
    {
        this.writer.createEmpty(this.original, this.documentRequirement(STUDY + CONSENT));

        this.carryOver(this.fixture.link(PROTOCOL, PROTOCOL), this.fixture.link(CONSENT, CONSENT));

        assertEquals(List.of(), this.documentsOf(this.followUp));
    }

    @Test
    void fillsAnEmptyDocumentTheFollowUpAlreadyHas() throws Exception
    {
        this.attach(this.original, STUDY + PROTOCOL, "final.pdf");
        this.writer.createEmpty(this.followUp, this.documentRequirement(AMENDMENT + PROTOCOL));

        this.carryOver(this.fixture.link(PROTOCOL, PROTOCOL));

        assertEquals(List.of("the content of final.pdf"), this.contentsOf(this.onlyDocument()));
    }

    @Test
    void keepsAFileTheFollowUpAlreadyHas() throws Exception
    {
        this.attach(this.original, STUDY + PROTOCOL, "final.pdf");
        this.attach(this.followUp, AMENDMENT + PROTOCOL, "amended.pdf");

        this.carryOver(this.fixture.link(PROTOCOL, PROTOCOL));

        assertEquals(List.of("the content of amended.pdf"), this.contentsOf(this.onlyDocument()));
    }

    @Test
    void recordsALinkToAPartThatTakesNoDocument() throws Exception
    {
        this.carryOver(this.fixture.link(PROTOCOL, FORM));

        this.fixture.assertProblemRecordedAbout(AMENDMENT + PROTOCOL);
        assertEquals(List.of(), this.documentsOf(this.followUp));
    }

    @Test
    void leavesLinksOnOtherKindsOfPartToTheirCarriers() throws Exception
    {
        this.carryOver(this.fixture.link(FORM, FORM));

        this.fixture.assertNoProblemRecorded();
        assertEquals(List.of(), this.documentsOf(this.followUp));
    }

    @Test
    void failsOnAFileItCannotReadInTheWayTheEngineTranslates() throws Exception
    {
        this.attach(this.original, STUDY + PROTOCOL, "final.pdf");
        this.original.adaptTo(Submission.class).getDocuments().get(0).getCurrentVersion().getFile().getUploadedFile()
            .getChild("jcr:content").adaptTo(Node.class).getProperty("jcr:data").remove();

        final PersistenceException failure =
            assertThrows(PersistenceException.class, () -> this.carryOver(this.fixture.link(PROTOCOL, PROTOCOL)));

        assertTrue(failure.getMessage().startsWith("Could not read "));
    }

    private void carryOver(final PartLink... links) throws PersistenceException
    {
        this.fixture.carryOver(this.carrier, links);
    }

    /** Attaches a file whose content names it. */
    private void attach(final Resource submission, final String requirement, final String name) throws Exception
    {
        final byte[] content = ("the content of " + name).getBytes(StandardCharsets.UTF_8);
        this.writer.attach(submission, this.documentRequirement(requirement), new Upload(name, PDF,
            this.context.resourceResolver().adaptTo(Session.class).getValueFactory()
                .createBinary(new ByteArrayInputStream(content))));
    }

    private Document onlyDocument()
    {
        final List<Document> documents = this.documentsOf(this.followUp);
        assertEquals(1, documents.size());
        return documents.get(0);
    }

    private List<Document> documentsOf(final Resource submission)
    {
        return submission.adaptTo(Submission.class).getDocuments();
    }

    private List<String> contentsOf(final Document document)
    {
        return document.getVersions().stream()
            .map(version -> version.getFile().getUploadedFile().getChild("jcr:content").getValueMap()
                .get("jcr:data", String.class))
            .toList();
    }

    private DocumentRequirement documentRequirement(final String path)
    {
        return this.fixture.resource(path).adaptTo(DocumentRequirement.class);
    }

    private void requirement(final String path, final String type) throws Exception
    {
        this.fixture.addPart(path, type, Requirement.RESOURCE_TYPE);
    }
}
