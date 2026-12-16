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
package io.uhndata.iap.schemas.editing.internal.checks;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

import org.apache.sling.api.resource.Resource;
import org.osgi.service.component.annotations.Component;
import org.osgi.service.component.annotations.Reference;
import org.osgi.service.component.annotations.ReferenceCardinality;
import org.osgi.service.component.annotations.ReferencePolicy;

import io.uhndata.iap.documents.generation.api.DocumentGenerator;
import io.uhndata.iap.documents.generation.api.GeneratedDocument;
import io.uhndata.iap.schemas.models.DocumentRequirement;
import io.uhndata.iap.validation.spi.ValidityCheck;

/**
 * Check that every generated document's template, which is what makes it generated, is a {@code .docx} no larger
 * than the generator takes.
 *
 * @version $Id$
 * @since 0.1.0
 */
@Component(service = ValidityCheck.class)
public class GeneratedDocumentCheck extends SchemaVersionCheck
{
    private static final String GENERIC_TYPE = "application/octet-stream";

    /** The part of a {@code .docx} that holds the document's body. */
    private static final String WORD_DOCUMENT_PART = "word/document.xml";

    /** What fills templates in, whose size limit a generated one is held to; none, where generation is not set up. */
    @Reference(cardinality = ReferenceCardinality.OPTIONAL, policy = ReferencePolicy.DYNAMIC)
    private volatile DocumentGenerator generator;

    /** Create the check, as the framework does. */
    public GeneratedDocumentCheck()
    {
    }

    /**
     * Create the check with a generator, as a test does.
     *
     * @param generator what fills templates in
     */
    GeneratedDocumentCheck(final DocumentGenerator generator)
    {
        this.generator = generator;
    }

    @Override
    public List<String> check(final Resource version)
    {
        return DraftParts.ofType(version, DraftParts.DOCUMENT_TYPE)
            .filter(part -> part.getChild(DocumentRequirement.GENERATION_TEMPLATE_CHILD) != null)
            .map(part -> problem(part, version))
            .flatMap(Optional::stream)
            .toList();
    }

    private Optional<String> problem(final Resource part, final Resource version)
    {
        final Resource template = Objects.requireNonNull(part.getChild(DocumentRequirement.GENERATION_TEMPLATE_CHILD),
            "Only a requirement with a template to generate from is checked");
        if (!isDocx(template)) {
            return Optional.of(DraftParts.describe(part, version)
                + " is generated, but its template is not a .docx file");
        }
        // Checked again here, where the uploads' own checks did not run: a bundle loads its schemas as content, and
        // the limit may have been lowered since
        final DocumentGenerator current = this.generator;
        if (current != null && sizeOf(template) > current.getMaxTemplateBytes()) {
            return Optional.of(DraftParts.describe(part, version) + " is generated, but its template is over the "
                + current.getMaxTemplateBytes() + "-byte limit of what can be filled in");
        }
        return Optional.empty();
    }

    /**
     * How large a template is, read through.
     *
     * @param template the template file
     * @return its size in bytes; 0 when it cannot be read, which the .docx check has already refused
     */
    static long sizeOf(final Resource template)
    {
        try (InputStream content = template.adaptTo(InputStream.class)) {
            return content == null ? 0 : content.transferTo(OutputStream.nullOutputStream());
        } catch (final IOException e) {
            return 0;
        }
    }

    private static boolean isDocx(final Resource template)
    {
        final String type = template.getValueMap().get("jcr:content/jcr:mimeType", String.class);
        if (GeneratedDocument.DOCX_MIME_TYPE.equals(type)) {
            return true;
        }
        // A file loaded with the bundle's content, or put in by hand, is named "template" with no extension to tell
        // its type by, and is recorded as generic: then what it holds decides
        return (type == null || GENERIC_TYPE.equals(type)) && holdsAWordDocument(template);
    }

    /**
     * Whether a file is a zip holding the main part every {@code .docx} has.
     *
     * @param template the template file
     * @return {@code false} when it has no content, cannot be read, or holds anything else
     */
    static boolean holdsAWordDocument(final Resource template)
    {
        final InputStream content = template.adaptTo(InputStream.class);
        if (content == null) {
            return false;
        }
        try (ZipInputStream zip = new ZipInputStream(content)) {
            for (ZipEntry entry = zip.getNextEntry(); entry != null; entry = zip.getNextEntry()) {
                if (WORD_DOCUMENT_PART.equals(entry.getName())) {
                    return true;
                }
            }
            return false;
        } catch (final IOException | IllegalArgumentException e) {
            // Not a zip, or cut short. An entry name that is not UTF-8, as a .docx's always are, is a ZipException on
            // recent JDKs but an IllegalArgumentException on older ones
            return false;
        }
    }
}
