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

import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;

import org.jetbrains.annotations.Nullable;

/**
 * The type of an uploaded document, as every upload handler reads it. The browser checks against its own copy, in
 * frontend-commons' {@code fileValidation.ts}: change both together.
 *
 * @version $Id$
 * @since 0.1.0
 */
public final class UploadTypes
{
    /** What a browser sends for a file whose type it does not know. */
    public static final String GENERIC_TYPE = "application/octet-stream";

    /** Types a browser may not know, or know only as the zip they are, by the extension that names them. */
    private static final Map<String, String> TYPE_BY_EXTENSION = Map.of(
        "pdf", "application/pdf",
        "docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "doc", "application/msword",
        "odt", "application/vnd.oasis.opendocument.text");

    /** What some browsers call a {@code .docx} or an {@code .odt}, which are zips. */
    private static final Set<String> CONTAINER_TYPES = Set.of("application/zip", "application/x-zip-compressed");

    private UploadTypes()
    {
    }

    /**
     * An upload's type, lower case and without parameters. Where the browser sent no type, the generic one, or only
     * the zip a document is, the file's extension decides.
     *
     * @param declared the type the browser sent, if any
     * @param fileName the file's name, if any
     * @return the type; {@code null} when none was sent and the extension is not a known one
     */
    @Nullable
    public static String of(@Nullable final String declared, @Nullable final String fileName)
    {
        final String sent = Objects.toString(declared, "").split(";", 2)[0].trim().toLowerCase(Locale.ROOT);
        if (!sent.isEmpty() && !GENERIC_TYPE.equals(sent) && !CONTAINER_TYPES.contains(sent)) {
            return sent;
        }
        final String name = Objects.toString(fileName, "");
        // A name with no dot has no extension: a file called "docx" is not a Word document
        final int dot = name.lastIndexOf('.');
        final String extension = dot < 0 ? "" : name.substring(dot + 1).toLowerCase(Locale.ROOT);
        return TYPE_BY_EXTENSION.getOrDefault(extension, sent.isEmpty() ? null : sent);
    }
}
