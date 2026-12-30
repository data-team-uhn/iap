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
package io.uhndata.iap.templates.internal;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

import org.apache.sling.api.resource.Resource;
import org.osgi.service.component.annotations.Activate;
import org.osgi.service.component.annotations.Component;
import org.osgi.service.component.annotations.Reference;
import org.osgi.service.component.annotations.ReferenceCardinality;
import org.osgi.service.component.annotations.ReferencePolicyOption;

import io.uhndata.iap.templates.api.TemplateVariables;
import io.uhndata.iap.templates.spi.TemplateVariablesProvider;

/**
 * Gathers the variables of every provider.
 *
 * @version $Id$
 * @since 0.1.0
 */
@Component(service = TemplateVariables.class)
public class TemplateVariablesImpl implements TemplateVariables
{
    private final List<TemplateVariablesProvider> providers;

    /**
     * Binds the providers. One registered later restarts this component, so it is asked from then on.
     *
     * @param providers what offers the variables, highest {@code service.ranking} first, which is how the framework
     *     passes services to a constructor
     */
    @Activate
    public TemplateVariablesImpl(
        @Reference(cardinality = ReferenceCardinality.MULTIPLE, policyOption = ReferencePolicyOption.GREEDY)
        final List<TemplateVariablesProvider> providers)
    {
        this.providers = List.copyOf(providers);
    }

    @Override
    public Map<String, Object> of(final Resource subject)
    {
        final Map<String, Object> variables = new HashMap<>();
        this.providers.forEach(provider -> provider.getVariables(subject).forEach(variables::putIfAbsent));
        return variables;
    }
}
