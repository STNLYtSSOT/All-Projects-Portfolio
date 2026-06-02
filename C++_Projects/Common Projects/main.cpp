#include <iostream>
#include <stdlib.h>

using namespace std;
/* In this example, we design an algorithm that calculates the monthly paycheck
   of a salesperson at a local department store.
   Every salesperson has a base salary. The salesperson also receives a bonus
   at the end of each month, based on the following criteria:
   #If the salesperson has been with the store for five years or less,
    the bonus is $10 for each year that he or she has worked there.
   #If the salesperson has been with the store for more than five years,
    the bonus is $20 for each year that he or she has worked there.
         The salesperson can earn an additional bonus as follows:
   #If the total sales made by the salesperson for the month are at least $5,000
	but less than $10,000, he or she receives a 3% commission on the sale.
   #If the total sales made by the salesperson for the month are at least $10,000,
	he or she receives a 6% commission on the sale.
*/

int main()
{  int years{};
   int choice{};

   double base_salary{};
   double sales{};
   double bonus{};
   double commission_1{};
   double commission_2{};


	 do{
         cout <<"=============Local Department Store=============="<< endl
              <<"1.Display Base_salary" << endl
              <<"2.Display Employee's Bonus" << endl
              <<"3.Display Employee's Commission's On Sales" << endl
              <<"4.Exit" << endl
              <<"CAUTION THE SYSTEM WONT WORK"
              <<" WITHOUT YOUR BASE SALARY INPUT" <<endl;

		 cout <<"Choose Your Option: ";
		 cin >> choice;
		 system("clear");

		 switch(choice){
		     case 1:
		         cout <<"Enter your base_salary: ";
		         cin >>base_salary;
		         cout <<"Your Salary is $" <<base_salary<<"."<<endl;
		         break;

			 case 2:
			     cout <<"Enter the number of years you have worked here: ";
			     cin >> years;

			     if(years <= 5){
			         bonus = 10;
			         int cal_bonus = years * bonus;
					 cout <<"Your Added Bonus is $10 each year of service" << endl
			              <<"Your salary is now $" << base_salary + cal_bonus <<endl;
				    }
				 else if(years > 5){
				     bonus = 20;
			         int cal_bonus = years * bonus;
					 cout <<"Your Added Bonus is $20 each year of service" << endl
			              <<"Your salary is now $" << base_salary + cal_bonus <<endl;
				    }
				 else{
				     cout <<"Invalid Input try Again" << endl;
				    }
                 break;


			 case 3:
			     cout << "Enter the sales you made for the month: ";
			     cin >> sales;
			     if(sales >= 5000 && sales < 10000){
			         commission_1 = static_cast<double>(3.00/100)* sales;
			         cout <<"You have a 3% commission on your sales which is:$ "<< commission_1 <<endl;
			         cout <<"You salary base salary is now:$ "<< base_salary + commission_1 << endl;

			        }

				 else if(sales>=10000){
				     commission_2 = static_cast<double>(6.00/100)* sales;
				     cout <<"You have a 6% commission on your sales which is:$ "<< commission_2 << endl;
				     cout <<"Your salary is now:$ " << base_salary + commission_2 << endl;
					}

				 else{


				    }
			     break;


			 case 4:
			     cout <<"System Existing.....Goodbye"<<endl;
			     break;

			 default:
			     cout <<"Invalid Option Try Again" <<endl;

		 }

		}while(choice != 4);



    cout << endl;
    return 0;
}
