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
package io.uhndata.iap.utils;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

/**
 * Unit tests for {@link UploadTypes}.
 *
 * @version $Id$
 * @since 0.1.0
 */
class UploadTypesTest
{
    private static final String DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

    @Test
    void aTypeTheBrowserSentWinsLowerCaseAndWithoutParameters()
    {
        assertEquals("text/plain", UploadTypes.of("Text/Plain; charset=UTF-8", "notes.docx"));
    }

    @Test
    void theExtensionNamesAnUntypedOrGenericUpload()
    {
        assertEquals(DOCX, UploadTypes.of(null, "letter.DOCX"));
        assertEquals("application/pdf", UploadTypes.of(UploadTypes.GENERIC_TYPE, "note.pdf"));
        assertEquals("application/vnd.oasis.opendocument.text", UploadTypes.of("", "letter.odt"));
    }

    @Test
    void theExtensionNamesADocumentTheBrowserOnlyKnowsAsAZip()
    {
        assertEquals(DOCX, UploadTypes.of("application/zip", "letter.docx"));
        assertEquals(DOCX, UploadTypes.of("application/x-zip-compressed", "letter.docx"));
        assertEquals("application/zip", UploadTypes.of("application/zip", "archive.zip"));
    }

    @Test
    void aNameWithNoDotHasNoExtension()
    {
        assertNull(UploadTypes.of(null, "docx"));
        assertEquals(UploadTypes.GENERIC_TYPE, UploadTypes.of(UploadTypes.GENERIC_TYPE, "pdf"));
    }

    @Test
    void anUnknownExtensionWithNothingSentHasNoType()
    {
        assertNull(UploadTypes.of(null, "notes.txt"));
        assertNull(UploadTypes.of(null, null));
    }
}
