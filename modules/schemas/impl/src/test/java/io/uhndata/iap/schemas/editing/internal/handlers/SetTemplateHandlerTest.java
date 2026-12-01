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
package io.uhndata.iap.schemas.editing.internal.handlers;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.Map;

import org.apache.sling.api.resource.PersistenceException;
import org.apache.sling.api.resource.Resource;
import org.apache.sling.testing.mock.sling.ResourceResolverType;
import org.apache.sling.testing.mock.sling.junit5.SlingContext;
import org.apache.sling.testing.mock.sling.junit5.SlingContextExtension;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mockito;

import io.uhndata.iap.documents.generation.api.DocumentGenerator;
import io.uhndata.iap.schemas.editing.internal.SchemaFixture;
import io.uhndata.iap.schemas.models.DocumentRequirement;
import io.uhndata.iap.schemas.models.Requirement;
import io.uhndata.iap.workflows.api.EventAttachment;
import io.uhndata.iap.workflows.api.InvalidPayloadException;
import io.uhndata.iap.workflows.api.WorkflowDefinitionException;
import io.uhndata.iap.workflows.api.WorkflowException;
import io.uhndata.iap.workflows.models.Activity;
import io.uhndata.iap.workflows.testing.RecordingTaskContext;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Unit tests for {@link SetTemplateHandler}: the upload becomes the requirement's template, replacing any before it,
 * and a generated requirement only takes a {@code .docx}.
 *
 * @version $Id$
 * @since 0.1.0
 */
@ExtendWith(SlingContextExtension.class)
class SetTemplateHandlerTest
{
    private static final String DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

    private static final byte[] CONTENT = { 0x50, 0x4B, 3, 4 };

    private final SlingContext context = new SlingContext(ResourceResolverType.JCR_OAK);

    private final DocumentGenerator generator = Mockito.mock(DocumentGenerator.class);

    private final SetTemplateHandler handler = new SetTemplateHandler(this.generator);

    private SchemaFixture fixture;

    private Resource version;

    @BeforeEach
    void setUp() throws PersistenceException
    {
        this.fixture = new SchemaFixture(this.context);
        this.context.addModelsForClasses(Requirement.class, DocumentRequirement.class);
        this.version = this.fixture.version(this.fixture.schema("study"), "v1", "draft");
        Mockito.when(this.generator.getMaxTemplateBytes()).thenReturn(DocumentGenerator.DEFAULT_MAX_TEMPLATE_BYTES);
    }

    @Test
    void hasItsAdvertisedName()
    {
        assertEquals(SetTemplateHandler.HANDLER_NAME, this.handler.getName());
    }

    @Test
    void storesTheUploadAsTheTemplate() throws WorkflowException, PersistenceException, IOException
    {
        final Resource consent = requirement("consent");

        this.handler.execute(task(consent, upload("consent.pdf", "application/pdf; charset=binary", CONTENT)));

        assertArrayEquals(CONTENT, templateOf("consent"));
        assertEquals("application/pdf", mimeTypeOf("consent"));
        assertFalse(consent.adaptTo(DocumentRequirement.class).isGenerated(), "a blank is not generated from");
    }

    @Test
    void storesATemplateToGenerateFromBesideTheBlankWhichItLeavesAlone()
        throws WorkflowException, PersistenceException, IOException
    {
        final Resource letter = requirement("letter");
        this.handler.execute(task(letter, upload("blank.pdf", "application/pdf", new byte[] { 1 })));
        this.context.resourceResolver().commit();

        this.handler.execute(toGenerateFrom(letter, upload("letter.docx", DOCX, CONTENT)));
        this.context.resourceResolver().commit();

        assertArrayEquals(CONTENT, fileOf("letter", DocumentRequirement.GENERATION_TEMPLATE_CHILD));
        assertArrayEquals(new byte[] { 1 }, templateOf("letter"));
        assertTrue(this.fixture.get(letter.getPath()).adaptTo(DocumentRequirement.class).isGenerated());
    }

    @Test
    void anActivityThatNamesNoChildIsADefinitionError() throws PersistenceException
    {
        final Resource consent = requirement("consent");
        final Map<String, Object> payload = Map.of(SetTemplateHandler.FILE_PARAMETER, upload("a.pdf", "application/pdf",
            CONTENT));

        assertThrows(WorkflowDefinitionException.class, () -> this.handler.execute(task(consent, payload, null)));
        assertThrows(WorkflowDefinitionException.class,
            () -> this.handler.execute(task(consent, payload, "jcr:content")));
    }

    @Test
    void replacesTheTemplateAlreadyThere() throws WorkflowException, PersistenceException, IOException
    {
        final Resource consent = requirement("consent");
        this.handler.execute(task(consent, upload("old.pdf", "application/pdf", new byte[] { 1 })));
        this.context.resourceResolver().commit();

        this.handler.execute(task(consent, upload("new.docx", DOCX, CONTENT)));

        assertArrayEquals(CONTENT, templateOf("consent"));
        assertEquals(DOCX, mimeTypeOf("consent"));
    }

    @Test
    void readsTheTypeFromTheExtensionWhenTheBrowserDoesNotKnowIt()
        throws WorkflowException, PersistenceException, IOException
    {
        // Browsers often send Office files untyped; this is also a template to generate from, which takes only a .docx
        final Resource letter = requirement("letter");

        this.handler.execute(toGenerateFrom(letter, upload("Letter.DOCX", "application/octet-stream", CONTENT)));

        assertEquals(DOCX, mimeTypeOf("letter", DocumentRequirement.GENERATION_TEMPLATE_CHILD));

        final Resource consent = requirement("consent");
        this.handler.execute(task(consent, upload(null, null, CONTENT)));

        assertEquals("application/octet-stream", mimeTypeOf("consent"), "nothing better is known about it");
    }

    @Test
    void takesADocxTheBrowserOnlyKnowsAsAZip() throws WorkflowException, PersistenceException, IOException
    {
        final Resource letter = requirement("letter");

        this.handler.execute(toGenerateFrom(letter, upload("letter.docx", "application/zip", CONTENT)));

        assertEquals(DOCX, mimeTypeOf("letter", DocumentRequirement.GENERATION_TEMPLATE_CHILD));
    }

    @Test
    void anUntypedFileNamedLikeAnExtensionIsNotThatType() throws PersistenceException
    {
        final Resource letter = requirement("letter");

        assertThrows(InvalidPayloadException.class,
            () -> this.handler.execute(toGenerateFrom(letter, upload("docx", null, CONTENT))));
    }

    @Test
    void refusesATemplateToGenerateFromThatIsNotADocx() throws PersistenceException
    {
        final Resource letter = requirement("letter");

        final InvalidPayloadException refusal = assertThrows(InvalidPayloadException.class,
            () -> this.handler.execute(toGenerateFrom(letter, upload("letter.pdf", "application/pdf", CONTENT))));

        assertTrue(refusal.getMessage().contains("has to be a Word (.docx) file"), refusal.getMessage());
        assertNull(this.fixture.get(this.version.getPath() + "/letter/generationTemplate"));
    }

    @Test
    void refusesAnEventWithoutAFile() throws PersistenceException
    {
        final Resource consent = requirement("consent");

        assertThrows(InvalidPayloadException.class,
            () -> this.handler.execute(task(consent, Map.of(), DocumentRequirement.TEMPLATE_CHILD)));
    }

    @Test
    void refusesATemplateToGenerateFromTooLargeToBeFilledIn() throws PersistenceException
    {
        final Resource letter = requirement("letter");

        final InvalidPayloadException refusal = assertThrows(InvalidPayloadException.class,
            () -> this.handler.execute(toGenerateFrom(letter,
                sized("huge.docx", DocumentGenerator.DEFAULT_MAX_TEMPLATE_BYTES + 1))));

        assertEquals("That file is 10.1 MB, and a template can be at most 10 MB", refusal.getMessage());
    }

    @Test
    void holdsATemplateToGenerateFromToTheLimitTheGeneratorIsGiven() throws PersistenceException
    {
        Mockito.when(this.generator.getMaxTemplateBytes()).thenReturn(5 * 1024 * 1024 / 2);
        final Resource letter = requirement("letter");

        final InvalidPayloadException refusal = assertThrows(InvalidPayloadException.class,
            () -> this.handler.execute(toGenerateFrom(letter, sized("large.docx", 3 * 1024 * 1024))));

        assertEquals("That file is 3 MB, and a template can be at most 2.5 MB", refusal.getMessage());
    }

    @Test
    void takesABlankLargerThanTheGeneratorWouldFillIn() throws WorkflowException, PersistenceException
    {
        // A scanned blank, never sent to the generator
        final Resource consent = requirement("consent");

        this.handler.execute(task(consent, sized("scan.pdf", 12L * 1024 * 1024)));

        Mockito.verifyNoInteractions(this.generator);
    }

    @Test
    void holdsABlankToWhatASubmitterMayUpload() throws PersistenceException
    {
        final Resource consent = requirement("consent");

        final InvalidPayloadException refusal = assertThrows(InvalidPayloadException.class,
            () -> this.handler.execute(task(consent, sized("scan.pdf", SetTemplateHandler.MAX_BLANK_BYTES + 1))));

        assertEquals("That file is 50.1 MB, and a template can be at most 50 MB", refusal.getMessage());
    }

    @Test
    void worksWhereNothingGeneratesDocuments() throws WorkflowException, PersistenceException, IOException
    {
        final SetTemplateHandler alone = new SetTemplateHandler(null);
        final Resource letter = requirement("letter");

        alone.execute(toGenerateFrom(letter, upload("letter.docx", DOCX, CONTENT)));

        assertArrayEquals(CONTENT, fileOf("letter", DocumentRequirement.GENERATION_TEMPLATE_CHILD));
    }

    // An upload of the given size, whose content is not read
    private static EventAttachment sized(final String fileName, final long size)
    {
        return new Upload(fileName, fileName.endsWith(".pdf") ? "application/pdf" : DOCX, CONTENT)
        {
            @Override
            public long getSize()
            {
                return size;
            }
        };
    }

    @Test
    void refusesATargetThatIsNotADocumentRequirement()
    {
        assertThrows(WorkflowDefinitionException.class,
            () -> this.handler.execute(task(this.version, upload("a.docx", DOCX, CONTENT))));
    }

    @Test
    void translatesAnUploadThatDiesWhileStoredIntoAPersistenceFailure() throws PersistenceException
    {
        final Resource consent = requirement("consent");
        final EventAttachment dying = new Upload("consent.pdf", "application/pdf", CONTENT)
        {
            @Override
            public InputStream openStream() throws IOException
            {
                throw new IOException("The connection was reset");
            }
        };

        assertThrows(PersistenceException.class, () -> this.handler.execute(task(consent, dying)));
    }

    private Resource requirement(final String name) throws PersistenceException
    {
        return this.fixture.create(this.version.getPath(), name, "sch:DocumentRequirement",
            Map.of("label", "The " + name), "draft");
    }

    // As setSchemaTemplate stores it: a blank
    private static RecordingTaskContext task(final Resource target, final EventAttachment file)
    {
        return task(target, Map.of(SetTemplateHandler.FILE_PARAMETER, file), DocumentRequirement.TEMPLATE_CHILD);
    }

    // As setSchemaGenerationTemplate stores it: what the document is generated from
    private static RecordingTaskContext toGenerateFrom(final Resource target, final EventAttachment file)
    {
        return task(target, Map.of(SetTemplateHandler.FILE_PARAMETER, file),
            DocumentRequirement.GENERATION_TEMPLATE_CHILD);
    }

    private static RecordingTaskContext task(final Resource target, final Map<String, Object> payload,
        final Object child)
    {
        final Activity activity = Mockito.mock(Activity.class);
        Mockito.when(activity.getPath()).thenReturn("/SystemWorkflows/setSchemaTemplate/v1/set");
        Mockito.when(activity.get(SetTemplateHandler.CHILD_PARAMETER)).thenReturn(child);
        return RecordingTaskContext.aimedAt(target).forEvent(SetTemplateHandler.HANDLER_NAME, payload)
            .performing(activity).build();
    }

    private static EventAttachment upload(final String fileName, final String mimeType, final byte[] content)
    {
        return new Upload(fileName, mimeType, content);
    }

    private byte[] templateOf(final String requirement) throws IOException
    {
        return fileOf(requirement, DocumentRequirement.TEMPLATE_CHILD);
    }

    private byte[] fileOf(final String requirement, final String child) throws IOException
    {
        this.context.resourceResolver().refresh();
        try (InputStream content = this.fixture.get(this.version.getPath() + "/" + requirement + "/" + child)
            .adaptTo(InputStream.class)) {
            return content.readAllBytes();
        }
    }

    private String mimeTypeOf(final String requirement)
    {
        return mimeTypeOf(requirement, DocumentRequirement.TEMPLATE_CHILD);
    }

    private String mimeTypeOf(final String requirement, final String child)
    {
        return this.fixture.get(this.version.getPath() + "/" + requirement + "/" + child + "/jcr:content")
            .getValueMap().get("jcr:mimeType", String.class);
    }

    /** A file as an event carries it. */
    private static class Upload implements EventAttachment
    {
        private final String fileName;

        private final String mimeType;

        private final byte[] content;

        Upload(final String fileName, final String mimeType, final byte[] content)
        {
            this.fileName = fileName;
            this.mimeType = mimeType;
            this.content = content.clone();
        }

        @Override
        public String getFileName()
        {
            return this.fileName;
        }

        @Override
        public String getMimeType()
        {
            return this.mimeType;
        }

        @Override
        public long getSize()
        {
            return this.content.length;
        }

        @Override
        public InputStream openStream() throws IOException
        {
            return new ByteArrayInputStream(this.content);
        }
    }
}
