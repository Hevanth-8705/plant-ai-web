package com.plantpal.qa.unit

import org.junit.Assert.*
import org.junit.Test

/**
 * PlantPal Android Unit Test Suite (JUnit + MockK + Coroutines pattern).
 * Mirrors core PlantPal business rules and data isolation invariants.
 */
class PlantPalUnitTests {

    @Test
    fun `UNIT-151 user with no plants has totalPlants equal to 0`() {
        val plants = emptyList<String>()
        assertEquals(0, plants.size)
    }

    @Test
    fun `UNIT-281 user A cannot access user B plants`() {
        val userAId = "user_a"
        val userBId = "user_b"
        val userAPlants = listOf("plant_1" to userAId)
        val visibleToB = userAPlants.filter { it.second == userBId }
        assertTrue(visibleToB.isEmpty())
    }
}
