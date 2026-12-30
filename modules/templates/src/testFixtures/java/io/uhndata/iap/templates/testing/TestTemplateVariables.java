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
package io.uhndata.iap.templates.testing;

import java.util.Arrays;
import java.util.Map;
import java.util.stream.Stream;

import org.apache.sling.api.resource.Resource;
import org.jetbrains.annotations.NotNull;

import io.uhndata.iap.templates.api.TemplateVariables;
import io.uhndata.iap.templates.internal.DateVariable;
import io.uhndata.iap.templates.internal.TemplateVariablesImpl;
import io.uhndata.iap.templates.spi.TemplateVariablesProvider;

/**
 * The variables the platform offers every template, and those of the providers under test. They stand in for the OSGi
 * service, which a test has no framework to look up.
 *
 * @version $Id$
 * @since 0.1.0
 */
public final class TestTemplateVariables implements TemplateVariables
{
    private final TemplateVariables variables;

    /**
     * Offers the variables of the platform and of the providers.
     *
     * @param providers the providers under test, highest ranking first
     */
    public TestTemplateVariables(final TemplateVariablesProvider... providers)
    {
        this.variables = new TemplateVariablesImpl(
            Stream.concat(Arrays.stream(providers), Stream.of(new DateVariable())).toList());
    }

    @Override
    public Map<String, Object> of(@NotNull final Resource subject)
    {
        return this.variables.of(subject);
    }
}
