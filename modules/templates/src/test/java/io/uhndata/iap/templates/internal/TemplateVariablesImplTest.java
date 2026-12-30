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

import java.util.List;
import java.util.Map;

import org.apache.sling.api.resource.Resource;
import org.apache.sling.testing.mock.sling.junit5.SlingContext;
import org.apache.sling.testing.mock.sling.junit5.SlingContextExtension;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;

import io.uhndata.iap.templates.api.TemplateVariables;
import io.uhndata.iap.templates.spi.TemplateVariablesProvider;

import static org.junit.jupiter.api.Assertions.assertEquals;

/**
 * Tests for {@link TemplateVariablesImpl}.
 *
 * @version $Id$
 */
@ExtendWith(SlingContextExtension.class)
class TemplateVariablesImplTest
{
    private final SlingContext context = new SlingContext();

    private Resource subject;

    @BeforeEach
    void setUp()
    {
        this.subject = this.context.create().resource("/Submissions/one");
    }

    @Test
    void offersWhatEachProviderGivesAboutTheSubject()
    {
        this.context.registerService(TemplateVariablesProvider.class, asked -> Map.of("path", asked.getPath()));
        this.context.registerService(TemplateVariablesProvider.class, asked -> Map.of("name", asked.getName()));
        final TemplateVariables variables = this.context.registerInjectActivateService(TemplateVariablesImpl.class);

        assertEquals(Map.of("path", "/Submissions/one", "name", "one"), variables.of(this.subject));
    }

    @Test
    void takesAVariableFromTheFirstProviderOfferingIt()
    {
        final TemplateVariables variables = new TemplateVariablesImpl(List.of(
            asked -> Map.of("date", "the deployment's"),
            asked -> Map.of("date", "the platform's")));

        assertEquals(Map.of("date", "the deployment's"), variables.of(this.subject));
    }

    @Test
    void letsTheCallerAddItsOwn()
    {
        final Map<String, Object> read = new TemplateVariablesImpl(List.of()).of(this.subject);

        read.put("event", "approved");

        assertEquals(Map.of("event", "approved"), read);
    }
}
