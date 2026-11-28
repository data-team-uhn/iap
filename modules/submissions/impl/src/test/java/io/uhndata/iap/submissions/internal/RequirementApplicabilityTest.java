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
package io.uhndata.iap.submissions.internal;

import org.junit.jupiter.api.Test;
import org.mockito.Mockito;

import io.uhndata.iap.schemas.models.Requirement;
import io.uhndata.iap.submissions.models.Submission;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Unit tests for {@link RequirementApplicability}. The submission stands in for the condition evaluator: deciding
 * one requirement may ask about others, as an answer operand in its condition would.
 *
 * @version $Id$
 * @since 0.1.0
 */
class RequirementApplicabilityTest
{
    private final RequirementApplicability applicability = new RequirementApplicability();

    private final Submission submission = Mockito.mock(Submission.class);

    private final Requirement first = createRequirement("first");

    private final Requirement second = createRequirement("second");

    private static Requirement createRequirement(final String name)
    {
        final Requirement requirement = Mockito.mock(Requirement.class);
        Mockito.when(requirement.getPath()).thenReturn("/Schemas/schema/1.0/" + name);
        return requirement;
    }

    private boolean isSecondApplicable()
    {
        return this.applicability.isApplicable(this.second, this.submission);
    }

    @Test
    void decidesByTheRequirementsCondition()
    {
        Mockito.when(this.submission.isApplicable(this.first)).thenReturn(false);

        assertFalse(this.applicability.isApplicable(this.first, this.submission));
    }

    @Test
    void decidesEachRequirementOnceInAChain()
    {
        Mockito.when(this.submission.isApplicable(this.first))
            .thenAnswer(call -> isSecondApplicable() && isSecondApplicable());
        Mockito.when(this.submission.isApplicable(this.second)).thenReturn(true);

        assertTrue(this.applicability.isApplicable(this.first, this.submission));
        Mockito.verify(this.submission, Mockito.times(1)).isApplicable(this.second);
    }

    @Test
    void countsARequirementAsApplyingWhileItIsDecided()
    {
        Mockito.when(this.submission.isApplicable(this.first)).thenAnswer(call -> isSecondApplicable());
        Mockito.when(this.submission.isApplicable(this.second))
            .thenAnswer(call -> this.applicability.isApplicable(this.first, this.submission));

        assertTrue(this.applicability.isApplicable(this.first, this.submission));
        Mockito.verify(this.submission, Mockito.times(1)).isApplicable(this.first);
    }

    // The second requirement was decided while the first only counted as applying, which holds inside that chain only
    @Test
    void decidesAgainWhatWasDecidedOnAnAssumption()
    {
        Mockito.when(this.submission.isApplicable(this.first))
            .thenAnswer(call -> isSecondApplicable() && isSecondApplicable());
        Mockito.when(this.submission.isApplicable(this.second))
            .thenAnswer(call -> this.applicability.isApplicable(this.first, this.submission));

        assertTrue(this.applicability.isApplicable(this.first, this.submission));
        Mockito.verify(this.submission, Mockito.times(2)).isApplicable(this.second);
    }

    // Answers can change between two evaluations, so nothing is kept once the outermost decision ends
    @Test
    void decidesAfreshOnceTheChainEnds()
    {
        Mockito.when(this.submission.isApplicable(this.first)).thenReturn(true, false);

        assertTrue(this.applicability.isApplicable(this.first, this.submission));
        assertFalse(this.applicability.isApplicable(this.first, this.submission));
    }
}
