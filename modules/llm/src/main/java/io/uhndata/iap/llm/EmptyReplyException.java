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
package io.uhndata.iap.llm;

import java.io.IOException;

import org.jetbrains.annotations.NotNull;

/**
 * The model was reached, but answered with no visible text. A model that reasons before it answers does this when its
 * reasoning uses up all the output tokens of the call, so asking it for less in one call can help.
 *
 * @version $Id$
 * @since 0.1.0
 */
public class EmptyReplyException extends IOException
{
    private static final long serialVersionUID = 1L;

    /**
     * Constructor.
     *
     * @param message what happened, for the log
     */
    public EmptyReplyException(@NotNull final String message)
    {
        super(message);
    }
}
