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
package io.uhndata.iap.schemas.models;

import java.util.Map;

import org.apache.sling.api.resource.Resource;
import org.apache.sling.testing.mock.sling.junit5.SlingContext;
import org.apache.sling.testing.mock.sling.junit5.SlingContextExtension;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;

import io.uhndata.iap.conditions.models.Condition;
import io.uhndata.iap.conditions.models.ConditionGroup;
import io.uhndata.iap.conditions.models.SingleCondition;
import io.uhndata.iap.content.models.Content;
import io.uhndata.iap.entities.models.EntityPart;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Unit tests for {@link Requirement}, through {@link ApprovalRequirement}, since a requirement is always of a concrete
 * type.
 *
 * @version $Id$
 * @since 0.1.0
 */
@ExtendWith(SlingContextExtension.class)
class RequirementTest
{
    private final SlingContext context = new SlingContext();

    @BeforeEach
    void setUp()
    {
        this.context.addModelsForClasses(Content.class, EntityPart.class, SingleCondition.class, ConditionGroup.class,
            ApprovalRequirement.class);
    }

    @Test
    void exposesItsIdentifier()
    {
        final Resource resource = this.context.create().resource("/Schemas/schema/1.0/identified", Map.of(
            "sling:resourceType", ApprovalRequirement.RESOURCE_TYPE,
            "jcr:uuid", "6f1c1e6a-9d2b-4a7e-8c3f-abcdef012345"));

        assertEquals("6f1c1e6a-9d2b-4a7e-8c3f-abcdef012345", resource.adaptTo(Requirement.class).getIdentifier());
    }

    @Test
    void exposesRequirementProperties()
    {
        final Resource resource = this.context.create().resource("/Schemas/schema/1.0/req", Map.of(
            "sling:resourceType", ApprovalRequirement.RESOURCE_TYPE,
            "sling:resourceSuperType", Requirement.RESOURCE_TYPE,
            "label", "REB approval",
            "description", "Approval from the Research Ethics Board"));
        final Requirement requirement = resource.adaptTo(Requirement.class);

        assertEquals("REB approval", requirement.getLabel());
        assertEquals("Approval from the Research Ethics Board", requirement.getDescription());
    }

    @Test
    void dispatchesToConcreteSubtype()
    {
        final Resource resource = this.context.create().resource("/Schemas/schema/1.0/req", Map.of(
            "sling:resourceType", ApprovalRequirement.RESOURCE_TYPE,
            "sling:resourceSuperType", Requirement.RESOURCE_TYPE,
            "label", "REB approval",
            "approverGroup", "reb-members"));
        final Requirement requirement = resource.adaptTo(Requirement.class);

        assertNotNull(requirement);
        assertEquals(ApprovalRequirement.class, requirement.getClass());
        assertEquals("REB approval", requirement.getLabel());
        assertEquals("reb-members", ((ApprovalRequirement) requirement).getApproverGroup());
    }

    // A Markdown file loaded as initial content keeps its extension in its node name
    @Test
    void findsItsTemplateByEitherName()
    {
        final Resource markdown = this.context.create().resource("/Schemas/schema/1.0/markdown",
            "sling:resourceType", ApprovalRequirement.RESOURCE_TYPE);
        this.context.create().resource(markdown.getPath() + "/template.md", "jcr:primaryType", "nt:file");
        final Resource both = this.context.create().resource("/Schemas/schema/1.0/both",
            "sling:resourceType", ApprovalRequirement.RESOURCE_TYPE);
        this.context.create().resource(both.getPath() + "/template.md", "jcr:primaryType", "nt:file");
        this.context.create().resource(both.getPath() + "/template", "jcr:primaryType", "nt:file");
        final Resource none = this.context.create().resource("/Schemas/schema/1.0/none",
            "sling:resourceType", ApprovalRequirement.RESOURCE_TYPE);

        assertEquals("template.md", markdown.adaptTo(Requirement.class).getReferenceTemplate().getName());
        assertEquals("template", both.adaptTo(Requirement.class).getReferenceTemplate().getName());
        assertNull(none.adaptTo(Requirement.class).getReferenceTemplate());
    }

    // Several requirements may share one template kept elsewhere, while a template of its own still wins
    @Test
    void findsASharedTemplateByItsPath()
    {
        final String shared = "/libs/iap/extractionTemplates/studyProtocol.md";
        this.context.create().resource(shared, "jcr:primaryType", "nt:file");
        final Resource sharing = this.context.create().resource("/Schemas/schema/1.0/sharing",
            "sling:resourceType", ApprovalRequirement.RESOURCE_TYPE, "templatePath", shared);
        final Resource own = this.context.create().resource("/Schemas/schema/1.0/own",
            "sling:resourceType", ApprovalRequirement.RESOURCE_TYPE, "templatePath", shared);
        this.context.create().resource(own.getPath() + "/template.md", "jcr:primaryType", "nt:file");
        final Resource missing = this.context.create().resource("/Schemas/schema/1.0/missing",
            "sling:resourceType", ApprovalRequirement.RESOURCE_TYPE, "templatePath", "/libs/iap/nowhere.md");
        final Resource blank = this.context.create().resource("/Schemas/schema/1.0/blank",
            "sling:resourceType", ApprovalRequirement.RESOURCE_TYPE, "templatePath", " ");

        assertEquals(shared, sharing.adaptTo(Requirement.class).getReferenceTemplate().getPath());
        assertEquals(own.getPath() + "/template.md", own.adaptTo(Requirement.class).getReferenceTemplate().getPath());
        assertNull(missing.adaptTo(Requirement.class).getReferenceTemplate());
        assertNull(blank.adaptTo(Requirement.class).getReferenceTemplate());
    }

    @Test
    void hasNoConditionWhenNotSet()
    {
        final Resource resource = this.context.create().resource("/Schemas/schema/1.0/req", Map.of(
            "sling:resourceType", ApprovalRequirement.RESOURCE_TYPE,
            "sling:resourceSuperType", Requirement.RESOURCE_TYPE));
        final Requirement requirement = resource.adaptTo(Requirement.class);

        assertNull(requirement.getCondition());
    }

    @Test
    void exposesSingleConditionAsCondition()
    {
        final Resource resource = this.context.create().resource("/Schemas/schema/1.0/req", Map.of(
            "sling:resourceType", ApprovalRequirement.RESOURCE_TYPE,
            "sling:resourceSuperType", Requirement.RESOURCE_TYPE));
        this.context.create().resource("/Schemas/schema/1.0/req/cond:condition", Map.of(
            "sling:resourceType", SingleCondition.RESOURCE_TYPE, "comparator", "equals"));
        final Requirement requirement = resource.adaptTo(Requirement.class);

        final Condition condition = requirement.getCondition();

        assertEquals(SingleCondition.class, condition.getClass());
        assertEquals("equals", ((SingleCondition) condition).getComparator());
    }

    @Test
    void exposesConditionGroupAsCondition()
    {
        final Resource resource = this.context.create().resource("/Schemas/schema/1.0/req", Map.of(
            "sling:resourceType", ApprovalRequirement.RESOURCE_TYPE,
            "sling:resourceSuperType", Requirement.RESOURCE_TYPE));
        this.context.create().resource("/Schemas/schema/1.0/req/cond:condition", Map.of(
            "sling:resourceType", ConditionGroup.RESOURCE_TYPE, "requireAll", true));
        final Requirement requirement = resource.adaptTo(Requirement.class);

        final Condition condition = requirement.getCondition();

        assertEquals(ConditionGroup.class, condition.getClass());
        assertTrue(((ConditionGroup) condition).isRequireAll());
    }
}
