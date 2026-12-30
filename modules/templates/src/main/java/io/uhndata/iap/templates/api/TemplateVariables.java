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

import org.apache.sling.api.resource.Resource;
import org.jetbrains.annotations.NotNull;

/**
 * What a template about a resource can read, such as a template for a submission's title or for an email about a
 * comment. The variables come from every {@link io.uhndata.iap.templates.spi.TemplateVariablesProvider} there is.
 *
 * @version $Id$
 * @since 0.1.0
 */
public interface TemplateVariables
{
    /**
     * The variables a template about a resource can read. They are read anew at each call, through the resource's own
     * session.
     *
     * @param subject what the template is about
     * @return the values by variable name, in a map the caller can add its own to; empty if nothing offers any
     */
    @NotNull
    Map<String, Object> of(@NotNull Resource subject);
}
