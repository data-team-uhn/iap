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
package io.uhndata.iap.submissions.spi;

import org.jetbrains.annotations.NotNull;

import io.uhndata.iap.content.models.Content;

/**
 * A part of a follow-up's schema version, joined to the part of the original's version that it starts from.
 *
 * @param part the part of the follow-up's schema version, such as a question
 * @param source the part of the original's schema version, which may be of another kind if the schema's author made a
 *            mistake
 * @version $Id$
 * @since 0.1.0
 */
public record PartLink(@NotNull Content part, @NotNull Content source)
{
}
