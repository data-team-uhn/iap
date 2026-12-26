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

import java.util.Objects;

import javax.jcr.Binary;

/**
 * A file to store in a document.
 *
 * @param title what the document is called from now on, usually the file's name; a generic title replaces {@code null}
 * @param mimeType the file's media type, such as {@code application/pdf}; {@link #UNKNOWN_TYPE} replaces {@code null}
 * @param content its bytes, readable through the session that stores them
 * @version $Id$
 * @since 0.1.0
 */
public record Upload(String title, String mimeType, Binary content)
{
    /** The media type of a file whose own type is not known. */
    public static final String UNKNOWN_TYPE = "application/octet-stream";

    /** The title of a file that has no name. */
    private static final String UNNAMED_TITLE = "Attachment";

    /** Fills in a title and a type for a file that comes without them. */
    public Upload
    {
        title = Objects.requireNonNullElse(title, UNNAMED_TITLE);
        mimeType = Objects.requireNonNullElse(mimeType, UNKNOWN_TYPE);
    }
}
