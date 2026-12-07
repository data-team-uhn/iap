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

import org.jetbrains.annotations.NotNull;

/**
 * Parses text templates a deployment can edit, such as the subject and bodies of an email, written in
 * <a href="https://velocity.apache.org/engine/devel/user-guide.html">Apache Velocity</a>.
 *
 * <p>A template is content, so it runs in a sandbox. It reaches nothing but the values it is given: {@code #include}
 * and {@code #parse} find no files, and a template cannot reflect its way out of a value. References are strict: a
 * variable nobody supplied fails the template, rather than leaving its name in the text.</p>
 *
 * @version $Id$
 * @since 0.1.0
 */
public interface TextTemplates
{
    /**
     * Parses a template once, so that it can be filled in many times.
     *
     * @param name what to call the template in error messages, before the line and column
     * @param text the template
     * @return the parsed template
     * @throws TemplateException if the template does not parse
     */
    @NotNull
    TextTemplate parse(@NotNull String name, @NotNull String text);
}
