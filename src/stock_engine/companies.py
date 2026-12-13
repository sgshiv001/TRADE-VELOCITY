"""NSE companies supported by the trading workspace."""

from dataclasses import dataclass


@dataclass(frozen=True, slots=True)
class Company:
    symbol: str
    name: str
    sector: str
    description: str
    website: str
    color: str

    @property
    def ticker(self) -> str:
        return f"{self.symbol}.NS"

    @property
    def quote_url(self) -> str:
        return f"https://finance.yahoo.com/quote/{self.ticker}/"


COMPANIES = {
    company.symbol: company for company in (
        Company("RELIANCE", "Reliance Industries", "Diversified", "An Indian group spanning energy, petrochemicals, retail, and digital services.", "https://www.ril.com/about", "#60a5fa"),
        Company("TCS", "Tata Consultancy Services", "Technology", "IT services, consulting, and business solutions for organizations worldwide.", "https://www.tcs.com/who-we-are", "#a78bfa"),
        Company("INFY", "Infosys", "Technology", "Digital services and consulting, including software development and enterprise transformation.", "https://www.infosys.com/about.html", "#38bdf8"),
        Company("HDFCBANK", "HDFC Bank", "Banking", "An Indian bank serving retail customers and businesses with banking and financial services.", "https://www.hdfc.bank.in/about-us", "#fb7185"),
        Company("ICICIBANK", "ICICI Bank", "Banking", "Banking and financial services for individuals, businesses, and corporations.", "https://www.icici.bank.in/about-us", "#fb923c"),
        Company("BHARTIARTL", "Bharti Airtel", "Telecommunications", "Telecommunications services, including mobile connectivity, broadband, and enterprise networks.", "https://www.airtel.in/", "#f472b6"),
        Company("LT", "Larsen & Toubro", "Industrials", "Engineering, construction, manufacturing, and technology businesses.", "https://www.larsentoubro.com/corporate/about-lt-group", "#fbbf24"),
        Company("ITC", "ITC", "Consumer goods", "An Indian group with FMCG, paperboards and packaging, agriculture, and IT businesses.", "https://itcportal.com/about-itc/our-profile.html", "#34d399"),
        Company("SBIN", "State Bank of India", "Banking", "Retail and commercial banking, lending, and investment services.", "https://sbi.co.in/", "#38bdf8"),
        Company("AXISBANK", "Axis Bank", "Banking", "Retail, commercial, and corporate banking services.", "https://www.axisbank.com/", "#f472b6"),
        Company("WIPRO", "Wipro", "Technology", "Technology services and consulting.", "https://www.wipro.com/", "#a78bfa"),
        Company("HCLTECH", "HCLTech", "Technology", "IT services, software, and engineering.", "https://www.hcltech.com/", "#60a5fa"),
        Company("TATASTEEL", "Tata Steel", "Materials", "Steel manufacturing and distribution.", "https://www.tatasteel.com/", "#94a3b8"),
        Company("MARUTI", "Maruti Suzuki India", "Automotive", "Passenger car manufacturing and sales.", "https://www.marutisuzuki.com/", "#fb923c"),
        Company("SUNPHARMA", "Sun Pharmaceutical Industries", "Healthcare", "Specialty and generic pharmaceuticals.", "https://sunpharma.com/", "#34d399"),
        Company("NTPC", "NTPC", "Utilities", "Power generation and energy projects.", "https://ntpc.co.in/", "#fbbf24"),
    )
}
