import { describe, it, expect } from 'vitest'
import { parseDietMeals } from '../lib/nutrition'

describe('parseDietMeals', () => {
  it('reads structured meal fields directly and preserves instructions', () => {
    const meals = parseDietMeals({
      day: 'Monday',
      breakfast: 'Oats with milk',
      lunch: 'Dal, rice, salad',
      dinner: 'Paneer wrap',
      instructions: 'Drink adequate water.',
    })
    expect(meals.map(m => m.label)).toEqual(['Breakfast', 'Lunch', 'Dinner', 'Instructions'])
    expect(meals[0].text).toBe('Oats with milk')
  })

  it('safely parses labeled free-text instructions without losing content', () => {
    const meals = parseDietMeals({
      day: 'Tuesday',
      instructions: 'Breakfast: Idli sambar. Lunch: Vegetable khichdi; Dinner: Grilled tofu',
    })
    expect(meals).toHaveLength(3)
    expect(meals[0]).toEqual({ key: 'breakfast', label: 'Breakfast', text: 'Idli sambar.' })
    expect(meals[1]).toEqual({ key: 'lunch', label: 'Lunch', text: 'Vegetable khichdi' })
    expect(meals[2]).toEqual({ key: 'dinner', label: 'Dinner', text: 'Grilled tofu' })
  })

  it('preserves unlabeled free-text instructions unchanged', () => {
    const meals = parseDietMeals({ day: 'Wednesday', instructions: 'Balanced home-cooked meals.' })
    expect(meals).toEqual([{ key: 'instructions', label: 'Assigned plan', text: 'Balanced home-cooked meals.' }])
  })

  it('returns empty array for unassigned days', () => {
    expect(parseDietMeals(null)).toEqual([])
    expect(parseDietMeals({ day: 'Sunday' })).toEqual([])
  })
})
