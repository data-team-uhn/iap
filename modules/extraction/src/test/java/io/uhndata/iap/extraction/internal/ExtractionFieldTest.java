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
package io.uhndata.iap.extraction.internal;

import java.util.List;

import org.junit.jupiter.api.Test;
import org.mockito.Mockito;

import io.uhndata.iap.schemas.models.OfferedOption;
import io.uhndata.iap.schemas.models.Question;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Unit tests for {@link ExtractionField}: what of a schema question reaches the model.
 *
 * @version $Id$
 * @since 0.1.0
 */
class ExtractionFieldTest
{
    private static final String VERSION = "/Schemas/proposal/v1";

    private static Question mockQuestion(final String extractionPrompt)
    {
        final Question question = Mockito.mock(Question.class);
        Mockito.when(question.getPath()).thenReturn(VERSION + "/common/title");
        Mockito.when(question.getText()).thenReturn("What is the title of the study?");
        Mockito.when(question.getDataType()).thenReturn("text");
        Mockito.when(question.getExtractionPrompt()).thenReturn(extractionPrompt);
        return question;
    }

    @Test
    void asksAQuestionWithoutInstructionsByItsTextAlone()
    {
        assertEquals("Find the title on the cover page.",
            ExtractionField.of("common.title", mockQuestion("  Find the title on the cover page. ")).instructions());
        final ExtractionField bare = ExtractionField.of("common.title", mockQuestion(null));
        assertEquals("", bare.instructions());
        assertEquals("What is the title of the study?", bare.text());
    }

    @Test
    void asksAYesOrNoDecision()
    {
        final ExtractionField field = ExtractionField.createYesNo("verdict", "Research proposal", "  Is it one?  ");

        assertEquals("verdict", field.key());
        assertEquals("Is it one?", field.instructions());
        assertEquals(List.of("yes", "no"), field.answer().options().stream().map(ExtractionField.Option::value)
            .toList());
        assertFalse(field.answer().multiple());
        assertEquals("", ExtractionField.createYesNo("verdict", "Research proposal", null).instructions());
    }

    @Test
    void keysAQuestionByItsPathInsideTheSchemaVersion()
    {
        assertEquals("common.title", ExtractionField.getKey(VERSION, mockQuestion("Find it.")));
        // A question outside the version keeps its whole path, dotted
        assertEquals(".Schemas.proposal.v1.common.title",
            ExtractionField.getKey("/elsewhere", mockQuestion("Find it.")));
    }

    @Test
    void readsEverythingAboutTheAnswerOffTheQuestion()
    {
        final Question question = mockQuestion("  Find the planned number of participants:\n- across all sites  ");
        Mockito.when(question.getDataType()).thenReturn(ExtractionField.LONG_TYPE);
        Mockito.when(question.getDescription()).thenReturn("Across all sites");
        Mockito.when(question.getPurpose()).thenReturn("Whether the size matches the aims");
        Mockito.when(question.isMultiple()).thenReturn(true);
        Mockito.when(question.getMinValue()).thenReturn(1.0);
        Mockito.when(question.getMaxValue()).thenReturn(5000.0);

        final ExtractionField field = ExtractionField.of("common.size", question);

        assertEquals("common.size", field.key());
        assertEquals("What is the title of the study?", field.text());
        assertEquals("Across all sites", field.description());
        assertEquals("Whether the size matches the aims", field.purpose());
        // The instructions keep their lines, which may lay out a list
        assertEquals("Find the planned number of participants:\n- across all sites", field.instructions());
        assertEquals(ExtractionField.LONG_TYPE, field.answer().dataType());
        assertTrue(field.answer().multiple());
        assertEquals(1.0, field.answer().minValue());
        assertEquals(5000.0, field.answer().maxValue());
        assertTrue(field.answer().options().isEmpty());
    }

    // A classification keeps its instructions on the requirement, not on its question
    @Test
    void asksAQuestionWithTheInstructionsItIsGiven()
    {
        final Question question = mockQuestion(null);

        assertEquals("Decide whether this is a proposal.",
            ExtractionField.of("screening.isProposal", question, " Decide whether this is a proposal. ")
                .instructions());
        assertEquals("", ExtractionField.of("screening.isProposal", question, null).instructions());
    }

    @Test
    void leavesOutWhatTheQuestionDoesNotSay()
    {
        final Question question = mockQuestion("Find it.");
        Mockito.when(question.getDescription()).thenReturn(" ");

        final ExtractionField field = ExtractionField.of("common.title", question);

        assertNull(field.description());
        assertNull(field.purpose());
        assertNull(field.answer().format());
    }

    @Test
    void takesAQuestionNamingNoDataTypeForText()
    {
        final Question question = mockQuestion("Find it.");
        Mockito.when(question.getDataType()).thenReturn(null);
        assertEquals(ExtractionField.TEXT_TYPE, ExtractionField.of("k", question).answer().dataType());

        Mockito.when(question.getDataType()).thenReturn(" ");
        assertEquals(ExtractionField.TEXT_TYPE, ExtractionField.of("k", question).answer().dataType());
    }

    @Test
    void prefersThePatternInWordsToTheExpression()
    {
        final Question question = mockQuestion("Find it.");
        Mockito.when(question.getPattern()).thenReturn("^[A-Z]{3}-\\d{4}$");
        assertEquals("^[A-Z]{3}-\\d{4}$", ExtractionField.of("k", question).answer().format());

        Mockito.when(question.getPatternMessage()).thenReturn("Three letters, a dash, four digits");
        assertEquals("Three letters, a dash, four digits", ExtractionField.of("k", question).answer().format());
    }

    // The offered options, not only the declared ones: a classification's categories come from a catalogue
    @Test
    void offersTheQuestionsOptionsInOrder()
    {
        final Question question = mockQuestion("Decide which.");
        Mockito.when(question.getOfferedOptions()).thenReturn(List.of(
            new OfferedOption("drug", "Drug", "Including biologics\n and vaccines"),
            new OfferedOption("device", " ", "")));

        final List<ExtractionField.Option> offered = ExtractionField.of("k", question).answer().options();

        assertEquals(List.of(new ExtractionField.Option("drug", "Drug", "Including biologics and vaccines"),
            // An option with no label is shown under its value
            new ExtractionField.Option("device", "device", null)), offered);
    }
}
