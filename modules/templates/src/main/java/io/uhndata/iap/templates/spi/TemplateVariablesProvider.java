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
package io.uhndata.iap.templates.spi;

import java.util.Map;

import org.apache.sling.api.resource.Resource;
import org.jetbrains.annotations.NotNull;

/**
 * Offers variables to the templates about a resource, such as the answers of a submission, or a tool that formats dates
 * whatever the template is about. Any bundle may register one.
 *
 * <p>When two providers offer the same variable, the one of the highest {@code service.ranking} gives its value, so a
 * deployment can replace a variable of the platform.</p>
 *
 * @version $Id$
 * @since 0.1.0
 */
public interface TemplateVariablesProvider
{
    /**
     * The variables this provider offers about a resource. A template fails on a variable nobody offers, so one that
     * holds nothing yet is offered empty rather than left out.
     *
     * @param subject what the template is about, content of any type
     * @return the values by variable name, such as {@code date}, each name a single word in camel case; empty if this
     *     provider has nothing to say about the resource
     */
    @NotNull
    Map<String, Object> getVariables(@NotNull Resource subject);
}
