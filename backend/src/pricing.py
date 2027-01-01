"""Rental price estimates"""

MAX_RENTAL_DAYS = 365


def rental_price(equipment, days):
    """
    The cheapest way to cover the days with the owner's daily, weekly and monthly prices.
    
    A longer rental never costs more than a shorter one would at the weekly or monthly price.
    """
    prices = [(1, equipment.daily_price), (7, equipment.weekly_price), (30, equipment.monthly_price)]
    prices = [(length, price) for length, price in prices if price]
    best = [0]
    for day in range(1, days + 1):
        best.append(min((best[max(0, day - length)] + price for length, price in prices), default=0))
    return round(best[days], 2)
