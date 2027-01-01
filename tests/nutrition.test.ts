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

  it('safely parses middle-dot (·) and pipe (|) separated meals without trailing delimiters', () => {
    const meals = parseDietMeals({
      day: 'Friday',
      instructions: 'Breakfast: Sprouts chaat + fruit · Lunch: Roti + rajma + salad · Dinner: Stir-fry greens + curd',
    })
    expect(meals).toEqual([
      { key: 'breakfast', label: 'Breakfast', text: 'Sprouts chaat + fruit' },
      { key: 'lunch', label: 'Lunch', text: 'Roti + rajma + salad' },
      { key: 'dinner', label: 'Dinner', text: 'Stir-fry greens + curd' },
    ])
    const piped = parseDietMeals({
      day: 'Saturday',
      instructions: 'Breakfast: Eggs | Lunch: Chicken rice | Dinner: Soup',
    })
    expect(piped.map(m => m.label)).toEqual(['Breakfast', 'Lunch', 'Dinner'])
    expect(piped[1].text).toBe('Chicken rice')
  })

  it('handles newline-separated, single-meal, empty meal, and malformed input safely', () => {
    const nl = parseDietMeals({ day: 'Monday', instructions: 'Breakfast: Poha\nLunch: Dal\nDinner: Curd rice' })
    expect(nl.map(m => m.key)).toEqual(['breakfast', 'lunch', 'dinner'])
    const single = parseDietMeals({ day: 'Thursday', instructions: 'Lunch: Paneer bowl' })
    expect(single).toEqual([{ key: 'lunch', label: 'Lunch', text: 'Paneer bowl' }])
    const emptyMeal = parseDietMeals({ day: 'Friday', instructions: 'Breakfast:   · Lunch: Dal' })
    expect(emptyMeal).toEqual([{ key: 'lunch', label: 'Lunch', text: 'Dal' }])
    const malformed = parseDietMeals({ day: 'Sunday', instructions: 'Breakfast: · Lunch: ' })
    expect(malformed).toEqual([{ key: 'instructions', label: 'Assigned plan', text: 'Breakfast: · Lunch:' }])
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
