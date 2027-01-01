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

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Checks, against the shipped {@code /libs/sch} definitions, that every requirement, form item and validation
 * resolves to {@code sch/SchemaPart}, and that a version and an answer option do not.
 *
 * @version $Id$
 * @since 0.1.0
 */
@ExtendWith(SlingContextExtension.class)
class SchemaPartTypeTest
{
    private static final String SCHEMA_PART = "sch/SchemaPart";

    private static final String SUPER_TYPE = "sling:resourceSuperType";

    private final SlingContext context = new SlingContext();

    @BeforeEach
    void setUp()
    {
        for (final String type : new String[] { "SchemaPart", "Requirement", "FormRequirement",
            "DocumentRequirement", "SectionRequirement", "ApprovalRequirement", "FormItem", "Section", "Question",
            "Validation", "AnswerOption", "SchemaVersion" }) {
            this.context.load().json("/SLING-INF/content/libs/sch/" + type + "/ROOT.json", "/libs/sch/" + type);
        }
    }

    @Test
    void requirementsFormItemsAndValidationsAreSchemaParts()
    {
        // Each node carries the supertype its node type sets, as in Oak
        assertTrue(this.isPart("sch/Question", "sch/FormItem"));
        assertTrue(this.isPart("sch/Section", "sch/FormItem"));
        assertTrue(this.isPart("sch/FormRequirement", "sch/Requirement"));
        assertTrue(this.isPart("sch/DocumentRequirement", "sch/Requirement"));
        assertTrue(this.isPart("sch/SectionRequirement", "sch/Requirement"));
        assertTrue(this.isPart("sch/ApprovalRequirement", "sch/Requirement"));
        assertTrue(this.isPart("sch/Validation", SCHEMA_PART));
    }

    @Test
    void versionsAndOptionsAreNot()
    {
        assertFalse(this.isPart("sch/SchemaVersion", null));
        assertFalse(this.isPart("sch/AnswerOption", "data/EntityPart"));
    }

    @Test
    void whatASubmitterGivesCanCarryOverAndNothingElse()
    {
        assertTrue(this.mayCarryOver("sch/Question", Question.class));
        assertTrue(this.mayCarryOver("sch/DocumentRequirement", DocumentRequirement.class));
        assertFalse(this.mayCarryOver("sch/FormRequirement", FormRequirement.class));
        assertFalse(this.mayCarryOver("sch/Section", Section.class));
    }

    @Test
    void aTypeThatSaysNothingTakesWhatTheTypeItExtendsSays()
    {
        this.context.create().resource("/libs/ext/Rating", SUPER_TYPE, "sch/Question");
        this.context.create().resource("/libs/ext/Secret", SUPER_TYPE, "sch/Question", "carriesOver", false);
        // Extends nothing the repository describes
        this.context.create().resource("/libs/ext/Odd", SUPER_TYPE, "ext/Missing");

        assertTrue(this.mayCarryOver("ext/Rating", Question.class));
        assertFalse(this.mayCarryOver("ext/Secret", Question.class));
        assertFalse(this.mayCarryOver("ext/Odd", Question.class));
    }

    @Test
    void aServletBoundToATypeDoesNotHideWhatTheTypeSays()
    {
        // Sling answers for such a type under the first search path too, with a resource that has no properties
        this.context.create().resource("/apps/sch/Question");

        assertTrue(this.mayCarryOver("sch/Question", Question.class));
    }

    @Test
    void aServletBoundToATypeDoesNotHideWhatItExtends()
    {
        this.context.create().resource("/libs/ext/Rating", SUPER_TYPE, "sch/Question");
        this.context.create().resource("/apps/ext/Rating");

        assertTrue(this.mayCarryOver("ext/Rating", Question.class));
    }

    @Test
    void aPartStartsFromOneThatTakesTheSameAnswerIfItsTypeLetsIt()
    {
        final Question question = this.create("sch/Question", Question.class);
        final Section section = this.create("sch/Section", Section.class);

        assertTrue(question.canStartFrom(question));
        assertFalse(question.canStartFrom(section));
        assertFalse(section.canStartFrom(section));
    }

    private boolean mayCarryOver(final String type, final Class<? extends SchemaPart> model)
    {
        return this.create(type, model).mayCarryOver();
    }

    private <T extends SchemaPart> T create(final String type, final Class<T> model)
    {
        this.context.addModelsForClasses(model);
        return this.context.create().resource("/Schemas/c/v/" + type.replace('/', '-'), "sling:resourceType", type)
            .adaptTo(model);
    }

    private boolean isPart(final String type, final String superType)
    {
        final Resource resource = superType == null
            ? this.context.create().resource("/Schemas/s/v/" + type.replace('/', '-'), "sling:resourceType", type)
            : this.context.create().resource("/Schemas/s/v/" + type.replace('/', '-'), Map.of(
                "sling:resourceType", type,
                SUPER_TYPE, superType));
        return resource.isResourceType(SCHEMA_PART);
    }
}
