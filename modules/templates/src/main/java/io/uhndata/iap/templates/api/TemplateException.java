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
package io.uhndata.iap.templates.api;

/**
 * A template that does not parse, or cannot be filled in with the values given. Its message names the template, and
 * the line and column where it failed.
 *
 * @version $Id$
 * @since 0.1.0
 */
public class TemplateException extends RuntimeException
{
    private static final long serialVersionUID = 2361937286719842615L;

    /**
     * A template failure.
     *
     * @param message what failed, and where
     * @param cause the engine's own failure
     */
    public TemplateException(final String message, final Throwable cause)
    {
        super(message, cause);
    }
}
