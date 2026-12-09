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

import java.util.Map;
import java.util.Set;

import org.jetbrains.annotations.NotNull;

/**
 * A parsed template, which can be filled in many times and by many threads at once.
 *
 * <p>A template has two ways to write something optional. {@code #if($name)} is for a variable that may not be
 * supplied at all. {@code $!{name}} is for one supplied as {@code null}, and still fails for a variable nobody
 * supplied.</p>
 *
 * @version $Id$
 * @since 0.1.0
 */
public interface TextTemplate
{
    /**
     * Fills in the template, putting each value in as it is.
     *
     * @param values the values the template may use, by variable name; the map is not changed
     * @return the filled in text
     * @throws TemplateException if the template uses a variable that is not among the values, or fails otherwise
     */
    @NotNull
    String render(@NotNull Map<String, ?> values);

    /**
     * Fills in the template, escaping each value for markup such as an HTML body. The template's own markup is left
     * alone. Accented letters stay as they are: Zoë stays Zoë.
     *
     * @param values the values the template may use, by variable name; the map is not changed
     * @return the filled in text
     * @throws TemplateException if the template uses a variable that is not among the values, or fails otherwise
     */
    @NotNull
    String renderEscapingMarkup(@NotNull Map<String, ?> values);

    /**
     * The variables the template reads, each as written up to its first call or index, such as
     * {@code answers.startDate} for {@code $answers.startDate.format('d MMMM')}. A loop variable or one set inside the
     * template is among them, as any reference is.
     *
     * @return the references, in no particular order
     */
    @NotNull
    Set<String> references();
}
