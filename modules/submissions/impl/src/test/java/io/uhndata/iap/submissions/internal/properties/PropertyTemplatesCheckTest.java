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
package io.uhndata.iap.submissions.internal.properties;

import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

import org.apache.sling.api.resource.Resource;
import org.apache.sling.testing.mock.sling.ResourceResolverType;
import org.apache.sling.testing.mock.sling.junit5.SlingContext;
import org.apache.sling.testing.mock.sling.junit5.SlingContextExtension;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;

import io.uhndata.iap.submissions.internal.CompletenessFixture;
import io.uhndata.iap.templates.testing.TestTextTemplates;

import static io.uhndata.iap.submissions.internal.CompletenessFixture.SUBMISSION_PATH;
import static io.uhndata.iap.submissions.internal.CompletenessFixture.VERSION_PATH;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Tests for {@link PropertyTemplatesCheck}: what keeps a schema version's property templates from being published.
 *
 * @version $Id$
 */
@ExtendWith(SlingContextExtension.class)
class PropertyTemplatesCheckTest
{
    private static final String TITLE = "title";

    private final SlingContext context = new SlingContext(ResourceResolverType.JCR_MOCK);

    private final PropertyTemplatesCheck check = new PropertyTemplatesCheck(new TestTextTemplates());

    @BeforeEach
    void setUp()
    {
        CompletenessFixture.setUp(this.context, Set.of());
    }

    @Test
    void appliesToSchemaVersionsAlone()
    {
        assertTrue(this.check.appliesTo(version()));
        assertFalse(this.check.appliesTo(this.context.resourceResolver().getResource(SUBMISSION_PATH)));
    }

    @Test
    void passesAVersionThatDeclaresNoTemplate()
    {
        assertEquals(List.of(), this.check.check(version()));
    }

    @Test
    void passesATemplateThatParsesWhateverItReads()
    {
        declare(Map.of(TITLE, "#foreach($word in [$!answers.details.note])$word#end $answers.details.mood "
            + "$date.format($answers.details.startDate, 'd MMMM') $submission.createdBy"));

        assertEquals(List.of(), this.check.check(version()));
    }

    @Test
    void refusesAPropertyASubmissionMayNotDerive()
    {
        declare(Map.of("createdBy", "$submission.serialNumber"));

        assertEquals(List.of("A submission cannot derive its createdBy; it can derive title"),
            this.check.check(version()));
    }

    @Test
    void refusesATemplateThatDoesNotParse()
    {
        declare(Map.of(TITLE, "#if($answers.details.note"));

        final List<String> problems = this.check.check(version());

        assertEquals(1, problems.size());
        assertTrue(problems.get(0).startsWith("The template of the submission's title does not parse"),
            problems.get(0));
    }

    private void declare(final Map<String, Object> templates)
    {
        final Map<String, Object> properties = new HashMap<>(templates);
        properties.put("jcr:primaryType", "sch:PropertyTemplates");
        this.context.create().resource(VERSION_PATH + "/sch:propertyTemplates", properties);
    }

    private Resource version()
    {
        return this.context.resourceResolver().getResource(VERSION_PATH);
    }
}
