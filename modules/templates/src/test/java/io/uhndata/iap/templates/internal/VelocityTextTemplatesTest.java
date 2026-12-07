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
import java.util.Set;

import org.junit.jupiter.api.Test;

import io.uhndata.iap.templates.api.TemplateException;
import io.uhndata.iap.templates.api.TextTemplate;
import io.uhndata.iap.templates.api.TextTemplates;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Tests for {@link VelocityTextTemplates}: what a template can express, and what it must not be able to do.
 *
 * @version $Id$
 */
class VelocityTextTemplatesTest
{
    private final TextTemplates templates = new VelocityTextTemplates();

    private String text(final String template, final Map<String, ?> values)
    {
        return this.templates.parse("test template", template).render(values);
    }

    private String markup(final String template, final Map<String, ?> values)
    {
        return this.templates.parse("test template", template).renderEscapingMarkup(values);
    }

    @Test
    void putsAValueWhereANameIs()
    {
        assertEquals("Dear Alice, hello", text("Dear ${name}, hello", Map.of("name", "Alice")));
        assertEquals("Dear Alice", text("Dear $name", Map.of("name", "Alice")));
    }

    @Test
    void reachesIntoAValue()
    {
        assertEquals("A proposal (approved)",
            text("$submission.title ($submission.status)",
                Map.of("submission", Map.of("title", "A proposal", "status", "approved"))));
    }

    @Test
    void leavesOutWhatDoesNotApply()
    {
        final String template = "#if($submission.status == 'rejected')Sorry.#{else}Congratulations.#end";

        assertEquals("Sorry.", text(template, Map.of("submission", Map.of("status", "rejected"))));
        assertEquals("Congratulations.", text(template, Map.of("submission", Map.of("status", "approved"))));
    }

    @Test
    void listsHoweverManyThereAre()
    {
        assertEquals("- yes\n- no\n",
            text("#foreach($answer in $answers)- $answer\n#end", Map.of("answers", List.of("yes", "no"))));
    }

    @Test
    void isFilledInAgainAndAgainOnceParsed()
    {
        final TextTemplate template = this.templates.parse("greeting", "Dear $name");

        assertEquals("Dear Alice", template.render(Map.of("name", "Alice")));
        assertEquals("Dear Bob", template.render(Map.of("name", "Bob")));
    }

    @Test
    void doesNotWriteBackIntoTheValuesItWasGiven()
    {
        final Map<String, Object> immutable = Map.of("answers", List.of("yes", "no"));
        assertEquals("[yes][no]", text("#foreach($a in $answers)[$a]#end", immutable));

        final Map<String, Object> mutable = new HashMap<>(immutable);
        text("#foreach($a in $answers)[$a]#end", mutable);
        assertEquals(Map.of("answers", List.of("yes", "no")), mutable);
    }

    @Test
    void escapesValuesForMarkup()
    {
        assertEquals("<p>A &lt;b&gt;bold&lt;/b&gt; &amp; brave proposal</p>",
            markup("<p>$title</p>", Map.of("title", "A <b>bold</b> & brave proposal")));
    }

    @Test
    void escapesWhatWouldEscapeAnAttributeToo()
    {
        assertEquals("<a title=\"He said &quot;no&quot;\">x</a>",
            markup("<a title=\"$note\">x</a>", Map.of("note", "He said \"no\"")));
    }

    @Test
    void leavesTheTemplatesOwnMarkupAlone()
    {
        assertEquals("<p><strong>Alice</strong></p>",
            markup("<p><strong>$name</strong></p>", Map.of("name", "Alice")));
    }

    @Test
    void escapesNothingInPlainText()
    {
        assertEquals("A <b>bold</b> & brave proposal",
            text("$title", Map.of("title", "A <b>bold</b> & brave proposal")));
    }

    @Test
    void leavesAnAccentedNameAlone()
    {
        assertEquals("Dear Zoë", markup("Dear $name", Map.of("name", "Zoë")));
    }

    @Test
    void refusesANameNobodySupplied()
    {
        final TemplateException failure = assertThrows(TemplateException.class, () -> text("Dear ${name}", Map.of()));

        assertTrue(failure.getMessage().contains("test template"), failure.getMessage());
        assertTrue(failure.getMessage().contains("line 1"), failure.getMessage());
        assertTrue(failure.getMessage().contains("name"), failure.getMessage());
    }

    @Test
    void testsForSomethingGenuinelyOptional()
    {
        // A quiet reference does not make a variable that nobody supplied optional
        assertEquals("Hello.", text("#if($note)Note: $note#{else}Hello.#end", Map.of()));
        assertThrows(TemplateException.class, () -> text("Dear $!{name}", Map.of()));
    }

    @Test
    void aValueSuppliedAsNothingRendersAsNothing()
    {
        // The markup escaping writes nothing for it too
        final Map<String, Object> values = new HashMap<>();
        values.put("note", null);

        assertEquals("Note: ", text("Note: $!note", values));
        assertEquals("<p>Note: </p>", markup("<p>Note: $!note</p>", values));
    }

    @Test
    void refusesATemplateThatDoesNotParse()
    {
        final TemplateException failure =
            assertThrows(TemplateException.class, () -> this.templates.parse("broken template", "#if($name"));

        assertTrue(failure.getMessage().contains("broken template"), failure.getMessage());
    }

    @Test
    void cannotReachTheFilesystem()
    {
        assertThrows(TemplateException.class, () -> text("#include('/etc/passwd')", Map.of()));
        assertThrows(TemplateException.class, () -> text("#parse('/etc/passwd')", Map.of()));
    }

    @Test
    void cannotReflectItsWayOutOfTheValues()
    {
        final Map<String, Object> values = Map.of("name", "Alice");

        assertEquals("java.lang.String", text("$name.getClass().getName()", values));
        assertThrows(TemplateException.class, () -> text("$name.getClass().getClassLoader()", values));
        assertThrows(TemplateException.class, () -> text("$name.class.classLoader", values));
        assertThrows(TemplateException.class, () -> text("$name.getClass().getMethods()", values));
        assertThrows(TemplateException.class, () -> text("$name.getClass().forName('java.lang.Runtime')", values));
    }

    @Test
    void namesTheVariablesItReads()
    {
        final TextTemplate template = this.templates.parse("title",
            "$!{answers.kind}: ${answers.startDate.format('d MMMM')} #if($submission.serialNumber)"
                + "($submission.serialNumber)#end #foreach($day in $answers.days[0])$day#end");

        assertEquals(Set.of("answers.kind", "answers.startDate.format", "submission.serialNumber", "answers.days",
            "day"), template.references());
    }
}
